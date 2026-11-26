"""
Async HTTP client for ComfyUI.
Loads a workflow JSON exported from ComfyUI in API format, injects the
prompt into the designated text node, randomizes the sampler seed, submits
the workflow, polls /history for completion, and downloads the resulting
image to the local temp directory.
"""
from __future__ import annotations
import asyncio, copy, json, random, uuid
from pathlib import Path
from typing import Any, Dict, Optional
import httpx
import structlog
from sync_daemon.config import DaemonSettings
from sync_daemon.utils.exceptions import ComfyUIWorkflowError

logger = structlog.get_logger(__name__)
_DEFAULT_WORKFLOW_PATH = Path(__file__).resolve().parent.parent / "workflows" / "comfy_recipe.json"

class ComfyUIClient:
    def __init__(self, settings: DaemonSettings, workflow_path: Optional[Path] = None,
                 prompt_node_id: str = "6", seed_node_id: str = "3", max_retries: int = 2) -> None:
        self.base_url = str(settings.COMFYUI_URL).rstrip("/")
        self.timeout = float(settings.COMFYUI_TIMEOUT)
        self.poll_interval = 1.0
        self.workflow_path = Path(workflow_path) if workflow_path else _DEFAULT_WORKFLOW_PATH
        self.prompt_node_id = prompt_node_id
        self.seed_node_id = seed_node_id
        self.max_retries = max_retries
        self._workflow_template = self._load_workflow_template()

    def _load_workflow_template(self) -> Dict[str, Any]:
        if not self.workflow_path.is_file():
            raise ComfyUIWorkflowError(f"Workflow file not found: {self.workflow_path}")
        try:
            data = json.loads(self.workflow_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise ComfyUIWorkflowError(f"Invalid JSON in {self.workflow_path}: {exc}") from exc
        for nid in (self.prompt_node_id, self.seed_node_id):
            if nid not in data:
                raise ComfyUIWorkflowError(f"Workflow missing node id '{nid}'. Available: {sorted(data.keys())}")
        return data

    def _build_workflow(self, prompt: str) -> Dict[str, Any]:
        wf = copy.deepcopy(self._workflow_template)
        wf[self.prompt_node_id]["inputs"]["text"] = prompt
        wf[self.seed_node_id]["inputs"]["seed"] = random.randint(1, 2**53 - 1)
        return wf

    async def generate_image(self, prompt: str, output_dir: Path) -> Path:
        output_dir.mkdir(parents=True, exist_ok=True)
        last_exc: Optional[Exception] = None
        for attempt in range(1, self.max_retries + 2):
            try:
                return await self._generate_image_once(prompt, output_dir)
            except (ComfyUIWorkflowError, httpx.HTTPError) as exc:
                last_exc = exc
                if attempt > self.max_retries:
                    break
                backoff = 2 ** (attempt - 1)
                logger.warning("comfy_attempt_failed", attempt=attempt, error=str(exc))
                await asyncio.sleep(backoff)
        assert last_exc is not None
        raise last_exc

    async def _generate_image_once(self, prompt: str, output_dir: Path) -> Path:
        workflow = self._build_workflow(prompt)
        prompt_id = await self._submit_workflow(workflow)
        filename = await self._poll_for_completion(prompt_id)
        return await self._download_image(filename, output_dir)

    async def _submit_workflow(self, workflow: Dict[str, Any]) -> str:
        payload = {"prompt": workflow, "client_id": str(uuid.uuid4())}
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.post(f"{self.base_url}/prompt", json=payload)
            if resp.status_code != 200:
                raise ComfyUIWorkflowError(f"/prompt {resp.status_code}: {resp.text[:300]}")
            data = resp.json()
            pid = data.get("prompt_id")
            if not pid:
                raise ComfyUIWorkflowError(f"/prompt missing prompt_id: {data}")
            return pid

    async def _poll_for_completion(self, prompt_id: str) -> str:
        max_attempts = max(1, int(self.timeout / self.poll_interval))
        for _ in range(max_attempts):
            await asyncio.sleep(self.poll_interval)
            try:
                async with httpx.AsyncClient(timeout=10) as client:
                    resp = await client.get(f"{self.base_url}/history/{prompt_id}")
                    resp.raise_for_status()
                    history = resp.json()
            except httpx.HTTPError:
                continue
            if prompt_id not in history:
                continue
            entry = history[prompt_id]
            status = entry.get("status", {})
            if status.get("status_str") == "error":
                raise ComfyUIWorkflowError(f"Workflow error: {json.dumps(status)[:300]}")
            if status.get("completed"):
                for node_out in entry.get("outputs", {}).values():
                    imgs = node_out.get("images") or []
                    if imgs:
                        return imgs[0]["filename"]
                raise ComfyUIWorkflowError("Completed but no image")
        raise ComfyUIWorkflowError(f"Timeout after {self.timeout}s")

    async def _download_image(self, filename: str, output_dir: Path) -> Path:
        url = f"{self.base_url}/view"
        params = {"filename": filename, "subfolder": "", "type": "output"}
        path = output_dir / filename
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            async with client.stream("GET", url, params=params) as resp:
                if resp.status_code != 200:
                    raise ComfyUIWorkflowError(f"/view {resp.status_code}: {await resp.aread()[:200]!r}")
                with open(path, "wb") as f:
                    async for chunk in resp.aiter_bytes():
                        f.write(chunk)
        return path
