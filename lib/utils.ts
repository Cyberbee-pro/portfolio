/**
 * Joins conditional class name tokens cleanly without runtime dependencies.
 */
export function cn(
  ...inputs: Array<string | false | null | undefined>
): string {
  return inputs.filter(Boolean).join(" ");
}
