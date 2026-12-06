import { NetSplitLogo } from './NetSplitLogo'

export function AboutView() {
  return (
    <section className="ns-card rounded-[22px] p-6">
      <div className="flex items-center gap-3.5">
        <div className="ns-hero-gradient flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm">
          <NetSplitLogo className="h-7 w-7" strokeWidth={2.3} />
        </div>
        <div>
          <h2 className="font-display text-2xl font-extrabold text-[#07152A] dark:text-white">
            NetSplit v1.0
          </h2>
          <p className="text-xs font-normal text-[#475569] dark:text-[#94A3B8]">
            Pembagi Iuran WiFi &amp; Buku Kas Lokal Offline
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#07152A]/[0.07] pt-4 dark:border-[#85CED1]/[0.10]">
        <div>
          <p className="text-[10.5px] font-medium tracking-[0.06em] text-[#475569] uppercase dark:text-[#94A3B8]">
            DEVELOPER &amp; CREATOR
          </p>
          <p className="font-display mt-0.5 text-lg font-extrabold text-[#07152A] dark:text-white">
            Bagaskoro / TFBAGAS
          </p>
        </div>
        <span className="font-mono-tech inline-flex items-center rounded-full bg-[#E6ECFB] px-3 py-1 text-xs text-[#0B3D91] dark:bg-[#122846] dark:text-[#00A3D9]">
          @tfbagas
        </span>
      </div>
    </section>
  )
}
