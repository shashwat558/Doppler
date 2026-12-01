import { cn } from '@/lib/utils'

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn('inline-flex items-center gap-2.5 font-semibold tracking-[-0.02em]', className)}
    >
      <span className="relative grid size-8 place-items-center overflow-hidden rounded-xl bg-[var(--ink)] text-white shadow-sm">
        <span className="absolute -top-1 -right-1 size-3 rounded-full bg-[var(--accent)]" />
        <span aria-hidden className="text-[13px] font-bold">
          A
        </span>
      </span>
      Avela
    </span>
  )
}
