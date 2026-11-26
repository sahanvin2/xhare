import { cn } from '../cn';
import { Icon } from '../icons';

export interface StepperStep {
  id: string;
  label: string;
  description?: string;
}

export interface StepperProps {
  steps: StepperStep[];
  /** Zero-based index of the current step. */
  current: number;
  onStepClick?: (index: number) => void;
  orientation?: 'horizontal' | 'vertical';
  className?: string;
}

/**
 * Multi-step wizard header. Completed steps show a check, the active step is
 * highlighted, and upcoming steps are muted. Steps are clickable when a
 * `onStepClick` handler is provided.
 */
export function Stepper({ steps, current, onStepClick, orientation = 'horizontal', className }: StepperProps) {
  if (orientation === 'vertical') {
    return (
      <ol className={cn('flex flex-col', className)}>
        {steps.map((step, index) => {
          const state = index < current ? 'done' : index === current ? 'active' : 'todo';
          return (
            <li key={step.id} className="flex gap-3">
              <div className="flex flex-col items-center">
                <StepCircle state={state} index={index} onClick={onStepClick} />
                {index < steps.length - 1 && <span className={cn('my-1 w-0.5 flex-1 rounded', index < current ? 'bg-primary' : 'bg-line')} />}
              </div>
              <div className="pb-5">
                <StepLabel step={step} state={state} />
              </div>
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <ol className={cn('flex items-start', className)}>
      {steps.map((step, index) => {
        const state = index < current ? 'done' : index === current ? 'active' : 'todo';
        return (
          <li key={step.id} className="flex flex-1 flex-col items-center gap-2">
            <div className="flex w-full items-center">
              <span className={cn('h-0.5 flex-1 rounded', index === 0 ? 'bg-transparent' : index <= current ? 'bg-primary' : 'bg-line')} />
              <StepCircle state={state} index={index} onClick={onStepClick} />
              <span className={cn('h-0.5 flex-1 rounded', index === steps.length - 1 ? 'bg-transparent' : index < current ? 'bg-primary' : 'bg-line')} />
            </div>
            <div className="text-center">
              <StepLabel step={step} state={state} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

type StepState = 'done' | 'active' | 'todo';

function StepCircle({
  state,
  index,
  onClick,
}: {
  state: StepState;
  index: number;
  onClick?: (index: number) => void;
}) {
  const clickable = Boolean(onClick);
  const circle = (
    <span
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm font-semibold transition-colors',
        state === 'done' && 'border-primary bg-primary text-white',
        state === 'active' && 'border-primary bg-surface-1 text-primary ring-2 ring-primary/40',
        state === 'todo' && 'border-line bg-surface-2 text-muted',
      )}
    >
      {state === 'done' ? <Icon name="check" size="sm" /> : index + 1}
    </span>
  );

  if (clickable) {
    return (
      <button
        type="button"
        aria-label={`Go to step ${index + 1}`}
        onClick={() => onClick?.(index)}
        className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-full"
      >
        {circle}
      </button>
    );
  }
  return circle;
}

function StepLabel({ step, state }: { step: StepperStep; state: StepState }) {
  return (
    <>
      <div className={cn('text-sm font-semibold', state === 'todo' ? 'text-muted' : 'text-fg')}>
        {step.label}
      </div>
      {step.description && (
        <div className="text-xs text-muted">{step.description}</div>
      )}
    </>
  );
}