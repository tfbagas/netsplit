import { NetSplitLogo } from './NetSplitLogo'

export function AboutView() {
  return (
    <section className="ns-card rounded-[24px] p-6">
      <div className="flex items-center gap-3.5">
        <div className="ns-hero-gradient flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm">
          <NetSplitLogo className="h-7 w-7" strokeWidth={2.3} />
        </div>
        <div>
          <h2 className="text-lg font-extrabold text-[#141619] dark:text-white">NetSplit v1.0</h2>
          <p className="text-xs font-medium text-[#64748B] dark:text-[#B3B4BD]">
            Pembagi Iuran WiFi & Buku Kas Lokal (IndexedDB)
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#141619]/[0.06] pt-4 dark:border-white/[0.08]">
        <div>
          <p className="text-[10px] font-bold tracking-[0.06em] text-[#64748B] uppercase dark:text-[#B3B4BD]">
            DEVELOPER & CREATOR
          </p>
          <p className="mt-0.5 text-sm font-extrabold text-[#141619] dark:text-white">
            Bagaskoro / TFBAGAS
          </p>
        </div>
        <span className="font-mono-tech inline-flex items-center rounded-full bg-[#EEF2FF] px-3 py-1 text-xs text-[#0A21C0] dark:bg-[#1E2952] dark:text-[#93C5FD]">
          @tfbagas
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <span className="rounded-lg bg-[#F4F5F7] px-2.5 py-1 text-[11px] font-bold text-[#475569] dark:bg-[#141619] dark:text-[#CBD5E1]">
          React + TypeScript
        </span>
        <span className="rounded-lg bg-[#F4F5F7] px-2.5 py-1 text-[11px] font-bold text-[#475569] dark:bg-[#141619] dark:text-[#CBD5E1]">
          IndexedDB Local
        </span>
        <span className="rounded-lg bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-bold text-[#0A21C0] dark:bg-[#1E2952] dark:text-[#93C5FD]">
          Windows .exe & Android .apk
        </span>
      </div>
    </section>
  )
}
