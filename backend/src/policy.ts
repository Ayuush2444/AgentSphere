export const tenantRoles = ['owner', 'builder', 'operator', 'auditor'] as const;
export class AppError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export function requireRole(role: string, allowed: readonly string[]) {
  if (!allowed.includes(role)) throw new AppError(403, 'Permission denied');
}
export type Step = { kind: 'model' | 'retrieve' | 'tool' | 'approval' | 'condition'; value: string; skip?: number };
export function validateSteps(steps: Step[]) {
  if (!Array.isArray(steps) || steps.length < 1 || steps.length > 12) {
    throw new AppError(400, 'Workflows require between 1 and 12 steps');
  }
  for (const [index, step] of steps.entries()) {
    if (!step || !['model', 'retrieve', 'tool', 'approval', 'condition'].includes(step.kind) ||
        typeof step.value !== 'string' || step.value.length > 4000) {
      throw new AppError(400, 'Invalid workflow step');
    }
    if (step.kind === 'condition' && (!Number.isInteger(step.skip) || step.skip! < 1 || index + step.skip! >= steps.length)) {
      throw new AppError(400, 'Conditions may only skip forward within the workflow');
    }
  }
  return steps;
}
export function modelText(output: unknown) {
  if (!output || typeof output !== 'object' || !('text' in output) || typeof output.text !== 'string' || output.text.length > 12000) {
    throw new AppError(502, 'Invalid model response');
  }
  return output.text;
}
export function assertBudget(consumed: number, reserve: number, limit: number) {
  if (consumed + reserve > limit) throw new AppError(429, 'Organization token quota exceeded');
}
