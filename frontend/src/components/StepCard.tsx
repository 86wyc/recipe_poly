import type { StepDependencyNode } from '@/lib/api-client';

function formatDuration(minutes: number): string {
  if (minutes < 1) {
    const secs = Math.round(minutes * 60);
    return `~${secs} sec`;
  }
  if (minutes < 60) {
    return `~${minutes} min`;
  }
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes - h * 60);
  return m ? `~${h} h ${m} min` : `~${h} h`;
}

function instructionText(step: StepDependencyNode): string {
  return step.plain_english?.trim() || step.description;
}

export function StepCard({ step, index }: { step: StepDependencyNode; index: number }) {
  return (
    <li className="rounded-lg border border-stone-300 bg-white p-4 shadow-sm">
      <div className="flex gap-4">
        <div className="flex-none w-7 h-7 rounded-full bg-stone-200 text-stone-700 text-sm font-semibold flex items-center justify-center">
          {index + 1}
        </div>
        <div className="flex-1 min-w-0">
          {step.title && (
            <h3 className="font-semibold text-stone-900 mb-1">{step.title}</h3>
          )}
          <p className="text-stone-700">{instructionText(step)}</p>
          {step.jargon_term && (
            <p className="mt-1 text-sm text-stone-500">
              <span className="font-medium">Term:</span> {step.jargon_term}
            </p>
          )}
          {step.visual_cue && (
            <p className="mt-2 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1">
              Done when: {step.visual_cue}
            </p>
          )}
          {(step.duration_minutes !== undefined || step.temp_celsius !== undefined) && (
            <p className="mt-2 text-sm text-stone-500">
              {step.duration_minutes !== undefined && formatDuration(step.duration_minutes)}
              {step.duration_minutes !== undefined && step.temp_celsius !== undefined && ' · '}
              {step.temp_celsius !== undefined && `${step.temp_celsius}°C`}
            </p>
          )}
        </div>
      </div>
    </li>
  );
}
