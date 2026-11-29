export function DnaMark({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`dna-mark ${className}`}><i /><i /><i /><i /></span>;
}
