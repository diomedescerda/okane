import { useStyle } from "../styles";

/** The logo mark of the active style. */
export function Seal({ className }: { className?: string }) {
  const { Mark } = useStyle();
  return <Mark className={className} />;
}
