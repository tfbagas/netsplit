import type { AppLanguage } from '../types'

export interface Translations {
  nav: {
    dashboard: string
    members: string
    sync: string
    settings: string
    ledger: string
    backToDashboard: string
    mainNavAria: string
    mobileNavAria: string
  }
  header: {
    hello: string
    export: string
    exportPdfTitle: string
    exportPdfSub: string
    exportExcelTitle: string
    exportExcelSub: string
    exportingPdf: string
    exportingExcel: string
    lightMode: string
    darkMode: string
    newPeriod: string
    openPeriod: string
    cancel: string
    selectMonth: string
    saved: string
    prevMonthAria: string
    nextMonthAria: string
  }
  intro: {
    skip: string
  }
  dashboard: {
    perPersonLabel: string
    perPersonUnit: string
    addManual: string
    importFile: string
    quickAddShort: string
    quickImportShort: string
    quickCashbookShort: string
    quickRemindShort: string
    quickCopiedShort: string
    roundingChipPrefix: string
    roundingChipNone: string
    editBillBtn: string
    openCashbook: string
    membersSectionTitle: string
    participantsUnit: string
    roundShort500: string
    roundShort1000: string
    totalBillLabel: string
    peopleUnit: string
    roundingOverlineNone: string
    roundingOverlinePrefix: string
    editBillTitle: string
    apply: string
    collectedLabel: string
    outstandingLabel: string
    cashShortLabel: string
    statUnpaid: string
    statUnpaidSub: string
    statOverdue: string
    statOverdueSub: string
    statPartial: string
    statPartialSub: string
    statPaid: string
    statPaidSub: string
    progressTrendTitle: string
    trendTitle: string
    trendToggleShow: string
    trendToggleHide: string
    cashCardTitle: string
    cashCardSub: string
    quickRemindLabel: string
    copyUnpaidList: string
    copiedUnpaidList: string
    dueBannerPrefix: string
    dueBannerOverdue: string
    filterAll: string
    filterUnpaid: string
    filterPartial: string
    filterPaid: string
    filterOverdue: string
    searchPlaceholder: string
    colMember: string
    colDue: string
    colAmount: string
    colStatus: string
    dueDefault: string
    dueCustom: string
    remainingLabel: string
    paidOnLabel: string
    statusUnpaid: string
    statusPartial: string
    statusPaid: string
    remindWa: string
    addWaGhost: string
    save: string
    dpAmountLabel: string
    dpNotesLabel: string
    dpSave: string
    emptyTitle: string
    emptyDesc: string
    emptyFilter: string
    showAll: string
    progressAriaLabel: string
    stickyFilterLate: string
  }
  members: {
    title: string
    shortTitle: string
    registered: string
    active: string
    leave: string
    graduated: string
    macCount: string
    statTotalMembers: string
    statTotalDevices: string
    searchPlaceholder: string
    filterAll: string
    slideDeleteAll: string
    devicesHeader: string
    noDevicesCompact: string
    addDeviceShort: string
    noWaYet: string
    pausedOnLeave: string
    dueDefaultPrefix: string
    chatWa: string
    fillWa: string
    emptyTitle: string
    emptyDesc: string
    emptyFilter: string
    deleteAllModalTitle: string
    deleteAllModalDesc: string
    deleteKeyword: string
    typeDeletePrompt: string
    confirmDeleteAll: string
  }
  memberForm: {
    addTitle: string
    editTitle: string
    closeAria: string
    fullNameLabel: string
    fullNamePlaceholder: string
    waLabel: string
    waPlaceholder: string
    instLabel: string
    instPlaceholder: string
    customDueLabel: string
    customDuePlaceholderPrefix: string
    customDueHintPrefix: string
    statusLabel: string
    statusActiveSub: string
    statusLeaveSub: string
    statusGraduatedSub: string
    devicesTitle: string
    addDeviceBtn: string
    noDevicesEmpty: string
    deviceLabelPlaceholder: string
    deviceMacPlaceholder: string
    removeDeviceAria: string
    deleteBtn: string
    deleteConfirmBtn: string
    closeBtn: string
    saveAndAddBtn: string
    saveBtn: string
    savingBtn: string
    errNameRequired: string
    errDueRange: string
    savedContinuePrefix: string
  }
  importModal: {
    title: string
    subtitle: string
    rowsDetectedPrefix: string
    closeAria: string
    checkingFile: string
    processingFile: string
    offlineProgressSuffix: string
    parseErrorFallback: string
    saveErrorFallback: string
    dropTitle: string
    dropSub: string
    pickFile: string
    manualTable: string
    formatHintLine: string
    selectAll: string
    selectedOf: string
    duplicatesFound: string
    includeInstTitle: string
    includeInstSub: string
    colSelect: string
    colName: string
    colInst: string
    colWa: string
    colStatus: string
    placeholderName: string
    placeholderInst: string
    placeholderWa: string
    statusDuplicate: string
    statusReady: string
    statusSkipped: string
    dupWaExists: string
    dupWaRepeat: string
    dupNameExists: string
    dupNameRepeat: string
    addManualRow: string
    readyToSaveNote: string
    invalidNamesPrefix: string
    invalidNamesSuffix: string
    cancel: string
    saveSelected: string
    saving: string
    changeFile: string
    showRaw: string
    hideRaw: string
    rawImageTitle: string
    rawTextTitle: string
    removeRowAria: string
  }
  sync: {
    title: string
    subtitle: string
    modeABadge: string
    modeATitle: string
    modeASub: string
    serverActive: string
    serverIdle: string
    ipPortLabel: string
    pinLabel: string
    lastLogLabel: string
    startHost: string
    stopHost: string
    browserFallbackTitle: string
    browserFallbackMsg: string
    tauriHostGuide: string
    localPrefix: string
    unitMembers: string
    unitPeriods: string
    unitBills: string
    portAria: string
    pinAria: string
    shufflePinAria: string
    modeBBadge: string
    modeBTitle: string
    connectedTo: string
    readyToConnect: string
    hostIpLabel: string
    sessionPinLabel: string
    checkConn: string
    checking: string
    scanQr: string
    closeCam: string
    diffHeader: string
    diffMembers: string
    diffPayments: string
    diffCash: string
    diffLocal: string
    diffHost: string
    diffNew: string
    diffUpdated: string
    mergeRecommended: string
    mergeRecommendedSub: string
    overwriteLocal: string
    overwriteLocalSub: string
    syncNow: string
    syncing: string
    syncDonePrefix: string
    modeCBadge: string
    modeCTitle: string
    modeCSub: string
    exportSyncFile: string
    importSyncFile: string
    applySyncFile: string
    mobileTabScan: string
    mobileTabHost: string
    scanGuideTitle: string
    scanGuideSub: string
    localOverviewTitle: string
    localOverviewSub: string
    tipSameWifi: string
    tipFirewall: string
    tipOfflineFile: string
  }
  settings: {
    title: string
    shortTitle: string
    profileTitle: string
    profileSub: string
    changePhoto: string
    removePhoto: string
    greetingNameLabel: string
    autoSaved: string
    appearanceTitle: string
    appLanguage: string
    darkModeLabel: string
    introToggleLabel: string
    replayIntro: string
    billingRulesTitle: string
    dueReminderLabel: string
    defaultDueLabel: string
    dueDayPrefix: string
    dueEveryMonth: string
    roundingLabel: string
    waTemplateTitle: string
    waPreviewLabel: string
    resetTemplate: string
    paymentCardTitle: string
    paymentCardOverline: string
    accountEmptyTab: string
    notConfigured: string
    accountHolderPrefix: string
    copyAccount: string
    copiedAccount: string
    editAccount: string
    doneEditAccount: string
    uploadQris: string
    removeQris: string
    enlargeQris: string
    noQrisHint: string
    backupTitle: string
    backupBtn: string
    restoreBtn: string
    countMembers: string
    countPeriods: string
    countBills: string
    countCash: string
    dangerTitle: string
    dangerSub: string
    slideDeleteMembers: string
    slideResetApp: string
    resetModalTitle: string
    resetBackupHint: string
    resetAckLabel: string
    resetKeyword: string
    resetPromptPrefix: string
    resetPromptSuffix: string
    resetNowBtn: string
    resettingBtn: string
    aboutSub: string
    devLabel: string
    shortcutsTitle: string
    shortcutSearch: string
    shortcutMonth: string
    shortcutTabs: string
  }
  ledger: {
    title: string
    subtitle: string
    balance: string
    fromRounding: string
    manualIn: string
    manualOut: string
    inflowLabel: string
    outflowLabel: string
    addTitle: string
    typeLabel: string
    periodLabel: string
    amountLabel: string
    descLabel: string
    saveBtn: string
    historyTitle: string
    emptyHistory: string
    automaticTag: string
    autoSurplusPrefix: string
  }
  toasts: {
    periodOpened: string
    memberSaved: string
    memberUpdated: string
    memberDeleted: string
    allMembersDeleted: string
    factoryResetDone: string
    importedMembers: string
    ledgerAdded: string
    ledgerDeleted: string
    settingsSaved: string
    dueReminderOn: string
    dueReminderOff: string
    reportDownloaded: string
    reportFailed: string
    roundingOff: string
    roundingSet: string
    backupRestored: string
    accountCopied: string
    unpaidListCopied: string
    closeToastAria: string
  }
}

export const TRANSLATIONS: Record<AppLanguage, Translations> = {
  id: {
    nav: {
      dashboard: 'Dashboard',
      members: 'Anggota',
      sync: 'Sinkron',
      settings: 'Pengaturan',
      ledger: 'Buku Kas WiFi',
      backToDashboard: 'Kembali ke Dashboard',
      mainNavAria: 'Navigasi utama',
      mobileNavAria: 'Navigasi seluler',
    },
    header: {
      hello: 'Hello',
      export: 'Export',
      exportPdfTitle: 'Laporan PDF (.pdf)',
      exportPdfSub: 'Ringkasan periode & daftar tagihan',
      exportExcelTitle: 'Pembukuan Excel (.xlsx)',
      exportExcelSub: 'Rumus SUM otomatis & blok tanda tangan',
      exportingPdf: 'Membuat PDF...',
      exportingExcel: 'Membuat Excel...',
      lightMode: 'Aktifkan mode terang',
      darkMode: 'Aktifkan mode gelap',
      newPeriod: '+ Periode Baru',
      openPeriod: 'Buka Periode',
      cancel: 'Batal',
      selectMonth: 'Pilih Bulan',
      saved: 'Tersimpan',
      prevMonthAria: 'Bulan sebelumnya ([)',
      nextMonthAria: 'Bulan berikutnya (])',
    },
    intro: {
      skip: 'Lewati',
    },
    dashboard: {
      perPersonLabel: 'IURAN PER ORANG',
      perPersonUnit: '/ orang',
      addManual: '+ Tambah',
      importFile: 'Impor File',
      quickAddShort: 'Tambah',
      quickImportShort: 'Impor',
      quickCashbookShort: 'Buku Kas',
      quickRemindShort: 'Tagih',
      quickCopiedShort: 'Disalin',
      roundingChipPrefix: 'Bulat Rp',
      roundingChipNone: 'Tanpa bulat',
      editBillBtn: 'Ubah Tagihan',
      openCashbook: 'Buka Buku Kas',
      membersSectionTitle: 'Daftar Peserta',
      participantsUnit: 'Peserta',
      roundShort500: 'Bulat 500',
      roundShort1000: 'Bulat 1rb',
      totalBillLabel: 'Total Tagihan',
      peopleUnit: 'Orang',
      roundingOverlineNone: 'PEMBULATAN • TANPA',
      roundingOverlinePrefix: 'PEMBULATAN • RP',
      editBillTitle: 'Total Tagihan & Pembulatan',
      apply: 'Terapkan',
      collectedLabel: 'Terkumpul',
      outstandingLabel: 'Sisa',
      cashShortLabel: 'Kas',
      statUnpaid: 'Belum',
      statUnpaidSub: 'orang',
      statOverdue: 'Telat',
      statOverdueSub: 'lewat tempo',
      statPartial: 'Cicil',
      statPartialSub: 'sebagian',
      statPaid: 'Lunas',
      statPaidSub: 'lunas',
      progressTrendTitle: 'PROGRES & TREN',
      trendTitle: 'Tren 6 Bulan',
      trendToggleShow: 'Lihat Tren',
      trendToggleHide: 'Sembunyikan',
      cashCardTitle: 'SALDO KAS WIFI',
      cashCardSub: 'Catatan kas bulan ini',
      quickRemindLabel: 'Tagih Cepat',
      copyUnpaidList: 'Salin Belum Bayar',
      copiedUnpaidList: 'Tersalin',
      dueBannerPrefix: 'Jatuh tempo Tgl',
      dueBannerOverdue: 'Telat',
      filterAll: 'Semua',
      filterUnpaid: 'Belum',
      filterPartial: 'Cicil',
      filterPaid: 'Lunas',
      filterOverdue: 'Telat',
      searchPlaceholder: 'Cari nama atau instansi',
      colMember: 'PESERTA',
      colDue: 'JATUH TEMPO',
      colAmount: 'TAGIHAN',
      colStatus: 'STATUS & AKSI',
      dueDefault: 'Tgl',
      dueCustom: 'Khusus Tgl',
      remainingLabel: 'Sisa',
      paidOnLabel: 'Lunas',
      statusUnpaid: 'Belum',
      statusPartial: 'Cicil',
      statusPaid: 'Lunas',
      remindWa: 'Tagih WA',
      addWaGhost: '+ No. WA',
      save: 'Simpan',
      dpAmountLabel: 'Nominal Bayar (Rp)',
      dpNotesLabel: 'Catatan (opsional)',
      dpSave: 'Simpan DP',
      emptyTitle: 'Belum ada peserta WiFi',
      emptyDesc: 'Tambahkan peserta manual atau impor daftar dari Excel, PDF, atau foto jadwal.',
      emptyFilter: 'Tidak ada peserta yang cocok dengan filter ini.',
      showAll: 'Tampilkan Semua',
      progressAriaLabel: 'Progres pelunasan iuran',
      stickyFilterLate: 'Filter Telat',
    },
    members: {
      title: 'Anggota & Perangkat',
      shortTitle: 'Anggota',
      registered: 'terdaftar',
      active: 'Aktif',
      leave: 'Cuti',
      graduated: 'Selesai',
      macCount: 'MAC',
      statTotalMembers: 'Total Anggota',
      statTotalDevices: 'Total Perangkat',
      searchPlaceholder: 'Cari nama, instansi, WA, atau MAC',
      filterAll: 'Semua',
      slideDeleteAll: 'Geser untuk Hapus Semua Anggota',
      devicesHeader: 'PERANGKAT',
      noDevicesCompact: '0 perangkat',
      addDeviceShort: '+ Perangkat',
      noWaYet: '+ No. WA',
      pausedOnLeave: 'Jeda saat cuti',
      dueDefaultPrefix: 'Tgl',
      chatWa: 'Chat WA',
      fillWa: '+ No. WA',
      emptyTitle: 'Belum ada anggota',
      emptyDesc: 'Tambahkan anggota manual atau impor dari Excel, PDF, atau foto jadwal.',
      emptyFilter: 'Tidak ada anggota yang cocok dengan pencarian ini.',
      deleteAllModalTitle: 'Hapus Semua Anggota?',
      deleteAllModalDesc:
        'Seluruh daftar anggota dan tagihan periode aktif akan dihapus permanen.',
      deleteKeyword: 'HAPUS',
      typeDeletePrompt: 'Ketik HAPUS untuk konfirmasi:',
      confirmDeleteAll: 'Hapus Semua Anggota',
    },
    memberForm: {
      addTitle: 'Tambah Anggota',
      editTitle: 'Edit Anggota',
      closeAria: 'Tutup dialog anggota',
      fullNameLabel: 'Nama Lengkap *',
      fullNamePlaceholder: 'Nama lengkap peserta',
      waLabel: 'Nomor WhatsApp',
      waPlaceholder: '08...',
      instLabel: 'Sekolah / Instansi',
      instPlaceholder: 'Opsional',
      customDueLabel: 'Jatuh Tempo Khusus (1-31)',
      customDuePlaceholderPrefix: 'Default Tgl',
      customDueHintPrefix: 'Kosongkan untuk mengikuti jadwal utama (Tgl',
      statusLabel: 'Status Keanggotaan',
      statusActiveSub: 'Ikut patungan',
      statusLeaveSub: 'Tidak ditagih',
      statusGraduatedSub: 'Keluar',
      devicesTitle: 'Perangkat & MAC Address',
      addDeviceBtn: 'Tambah',
      noDevicesEmpty: 'Belum ada perangkat dicatat.',
      deviceLabelPlaceholder: 'Label (mis. Laptop Asus)',
      deviceMacPlaceholder: 'AA:BB:CC:11:22:33',
      removeDeviceAria: 'Hapus perangkat',
      deleteBtn: 'Hapus',
      deleteConfirmBtn: 'Yakin Hapus?',
      closeBtn: 'Batal',
      saveAndAddBtn: 'Simpan & Tambah',
      saveBtn: 'Simpan',
      savingBtn: 'Menyimpan...',
      errNameRequired: 'Nama lengkap wajib diisi.',
      errDueRange: 'Tanggal jatuh tempo khusus harus antara 1 sampai 31.',
      savedContinuePrefix: 'tersimpan. Lanjut isi peserta berikutnya.',
    },
    importModal: {
      title: 'Impor Daftar Peserta',
      subtitle: 'Periksa nama dan nomor WA sebelum disimpan.',
      rowsDetectedPrefix: 'baris terdeteksi.',
      closeAria: 'Tutup impor peserta',
      checkingFile: 'Memeriksa berkas...',
      processingFile: 'Memproses berkas...',
      offlineProgressSuffix: 'diproses lokal',
      parseErrorFallback: 'Gagal membaca berkas unggahan.',
      saveErrorFallback: 'Gagal menyimpan peserta.',
      dropTitle: 'Pilih atau seret file ke sini',
      dropSub: 'Excel (.xlsx, .xls, .csv), PDF jadwal, atau foto tabel (.jpg, .png, .webp)',
      pickFile: 'Pilih File',
      manualTable: 'Isi Manual',
      formatHintLine: 'Mendukung Excel (.xlsx, .csv), PDF jadwal, atau foto tabel.',
      selectAll: 'Pilih Semua',
      selectedOf: 'dipilih',
      duplicatesFound: 'duplikat',
      includeInstTitle: 'Sertakan Instansi',
      includeInstSub: 'Simpan kolom sekolah / kampus',
      colSelect: 'Pilih',
      colName: 'Nama Lengkap',
      colInst: 'Instansi',
      colWa: 'WhatsApp',
      colStatus: 'Status',
      placeholderName: 'Nama peserta',
      placeholderInst: 'Opsional',
      placeholderWa: '08...',
      statusDuplicate: 'Duplikat',
      statusReady: 'Siap',
      statusSkipped: 'Dilewati',
      dupWaExists: 'WA sudah ada',
      dupWaRepeat: 'WA ganda',
      dupNameExists: 'Sudah ada',
      dupNameRepeat: 'Nama ganda',
      addManualRow: '+ Tambah Baris',
      readyToSaveNote: 'peserta siap disimpan',
      invalidNamesPrefix: 'Ada',
      invalidNamesSuffix: 'baris terpilih tanpa nama.',
      cancel: 'Batal',
      saveSelected: 'Simpan Peserta',
      saving: 'Menyimpan...',
      changeFile: 'Ganti File',
      showRaw: 'Teks Mentah',
      hideRaw: 'Tutup Mentah',
      rawImageTitle: 'Pratinjau Gambar',
      rawTextTitle: 'Teks Terbaca',
      removeRowAria: 'Hapus baris',
    },
    sync: {
      title: 'Sinkron Perangkat',
      subtitle: 'Transfer lokal via WiFi LAN & file .netsplit',
      modeABadge: 'Host LAN (.exe)',
      modeATitle: 'Pairing QR WiFi Lokal',
      modeASub: 'Arahkan kamera HP di menu Sinkron ke QR ini.',
      serverActive: 'Server Aktif',
      serverIdle: 'Siap Dinyalakan',
      ipPortLabel: 'IP & PORT LAN',
      pinLabel: 'PIN 4-DIGIT',
      lastLogLabel: 'AKTIVITAS LAN',
      startHost: 'Aktifkan Host LAN',
      stopHost: 'Matikan Host LAN',
      browserFallbackTitle: 'Host LAN tersedia di aplikasi Windows (.exe)',
      browserFallbackMsg:
        'Di browser web, gunakan Gabung ke Host atau kirim berkas .netsplit di sebelah kanan.',
      tauriHostGuide: 'Nyalakan Host LAN (port 8765) untuk menampilkan kode QR pairing.',
      localPrefix: 'Lokal',
      unitMembers: 'anggota',
      unitPeriods: 'periode',
      unitBills: 'tagihan',
      portAria: 'Port Server LAN',
      pinAria: 'PIN sesi 4 digit',
      shufflePinAria: 'Acak PIN baru',
      modeBBadge: 'Gabung ke Host',
      modeBTitle: 'Hubungkan ke Host LAN',
      connectedTo: 'Terhubung ke',
      readyToConnect: 'Menunggu Koneksi',
      hostIpLabel: 'IP HOST & PORT',
      sessionPinLabel: 'PIN SESI',
      checkConn: 'Cek Koneksi',
      checking: 'Mengecek...',
      scanQr: 'Scan QR',
      closeCam: 'Tutup Kamera',
      diffHeader: 'RINGKASAN PERUBAHAN',
      diffMembers: 'Anggota',
      diffPayments: 'Pembayaran',
      diffCash: 'Buku Kas',
      diffLocal: 'Lokal',
      diffHost: 'Host',
      diffNew: 'baru',
      diffUpdated: 'ubah',
      mergeRecommended: 'Gabungkan Terbaru',
      mergeRecommendedSub: 'Ambil pembaruan terbaru dari kedua perangkat.',
      overwriteLocal: 'Timpa Data Lokal',
      overwriteLocalSub: 'Ganti penuh data lokal dengan salinan Host.',
      syncNow: 'Sinkronkan Sekarang',
      syncing: 'Menyinkronkan...',
      syncDonePrefix: 'Sinkronisasi selesai',
      modeCBadge: 'Berkas .netsplit',
      modeCTitle: 'Transfer Paket .netsplit',
      modeCSub: 'Alternatif offline saat beda WiFi atau terblokir firewall. Kirim via WA atau USB.',
      exportSyncFile: 'Ekspor .netsplit',
      importSyncFile: 'Impor .netsplit',
      applySyncFile: 'Terapkan Paket',
      mobileTabScan: 'Scan QR Host',
      mobileTabHost: 'Perangkat Host',
      scanGuideTitle: 'Arahkan kamera ke QR di Laptop (.exe)',
      scanGuideSub: 'Pastikan HP dan Laptop terhubung ke WiFi yang sama',
      localOverviewTitle: 'Data Lokal & Tips Jaringan',
      localOverviewSub: 'Sinkronisasi berjalan 100% lokal tanpa cloud.',
      tipSameWifi: 'Hubungkan Laptop (.exe) dan HP (.apk) ke SSID WiFi yang sama.',
      tipFirewall: 'Izinkan port 8765 di Windows Firewall saat pertama menyalakan Host LAN.',
      tipOfflineFile: 'Jika jaringan kantor memisahkan klien LAN, kirim file .netsplit via WA/USB.',
    },
    settings: {
      title: 'Pengaturan & Tentang',
      shortTitle: 'Pengaturan',
      profileTitle: 'Profil & Tampilan',
      profileSub: 'Ditampilkan pada sapaan header.',
      changePhoto: 'Ganti Foto',
      removePhoto: 'Hapus',
      greetingNameLabel: 'Nama Sapaan',
      autoSaved: 'Tersimpan',
      appearanceTitle: 'Tampilan & Bahasa',
      appLanguage: 'Bahasa Aplikasi',
      darkModeLabel: 'Mode Gelap',
      introToggleLabel: 'Intro Pembuka',
      replayIntro: 'Putar Ulang',
      billingRulesTitle: 'Aturan Tagihan & WhatsApp',
      dueReminderLabel: 'Pengingat Jatuh Tempo',
      defaultDueLabel: 'Tanggal Jatuh Tempo Default',
      dueDayPrefix: 'Tgl',
      dueEveryMonth: 'tiap bulan',
      roundingLabel: 'Pembulatan ke Kas WiFi',
      waTemplateTitle: 'Template Pesan WhatsApp',
      waPreviewLabel: 'PRATINJAU PESAN',
      resetTemplate: 'Reset bawaan',
      paymentCardTitle: 'Rekening & QRIS',
      paymentCardOverline: 'REKENING & PEMBAYARAN QRIS',
      accountEmptyTab: 'Rekening belum diatur',
      notConfigured: 'Belum diatur',
      accountHolderPrefix: 'a.n.',
      copyAccount: 'Salin',
      copiedAccount: 'Tersalin',
      editAccount: 'Edit Rekening',
      doneEditAccount: 'Selesai',
      uploadQris: 'Upload QRIS',
      removeQris: 'Hapus QRIS',
      enlargeQris: 'Perbesar',
      noQrisHint: 'Belum ada QRIS',
      backupTitle: 'Data, Reset & Tentang',
      backupBtn: 'Backup .json',
      restoreBtn: 'Restore .json',
      countMembers: 'Anggota',
      countPeriods: 'Periode',
      countBills: 'Tagihan',
      countCash: 'Kas',
      dangerTitle: 'Zona Reset Data',
      dangerSub: 'Tindakan di bawah menghapus data secara permanen dari perangkat ini.',
      slideDeleteMembers: 'Geser untuk Hapus Semua Anggota',
      slideResetApp: 'Geser untuk Reset Seluruh Data',
      resetModalTitle: 'Hapus Seluruh Data?',
      resetBackupHint: 'Simpan cadangan dulu sebelum reset:',
      resetAckLabel: 'Saya paham seluruh riwayat tagihan, kas, dan anggota akan terhapus permanen.',
      resetKeyword: 'RESET',
      resetPromptPrefix: 'Ketik',
      resetPromptSuffix: 'untuk konfirmasi:',
      resetNowBtn: 'Reset Sekarang',
      resettingBtn: 'Mereset...',
      aboutSub: 'Pembagi iuran WiFi & buku kas lokal',
      devLabel: 'DEVELOPER',
      shortcutsTitle: 'Pintasan Keyboard',
      shortcutSearch: 'Cari',
      shortcutMonth: 'Ganti bulan',
      shortcutTabs: 'Pindah tab',
    },
    ledger: {
      title: 'Buku Kas WiFi',
      subtitle: 'Surplus pembulatan dan catatan kas manual.',
      balance: 'Saldo Kas WiFi',
      fromRounding: 'Surplus Pembulatan',
      manualIn: 'Kas Masuk',
      manualOut: 'Kas Keluar',
      inflowLabel: 'Pemasukan',
      outflowLabel: 'Pengeluaran',
      addTitle: 'Catat Transaksi Kas',
      typeLabel: 'Jenis',
      periodLabel: 'Periode',
      amountLabel: 'Nominal (Rp)',
      descLabel: 'Keterangan',
      saveBtn: 'Simpan',
      historyTitle: 'Riwayat Mutasi Kas',
      emptyHistory: 'Belum ada transaksi kas.',
      automaticTag: 'Otomatis',
      autoSurplusPrefix: 'Selisih pembulatan',
    },
    toasts: {
      periodOpened: 'Periode {label} dibuka.',
      memberSaved: '"{name}" tersimpan.',
      memberUpdated: 'Perubahan "{name}" tersimpan.',
      memberDeleted: 'Anggota dihapus.',
      allMembersDeleted: 'Semua anggota & tagihan aktif dihapus.',
      factoryResetDone: 'Seluruh data telah direset.',
      importedMembers: '{count} peserta berhasil diimpor.',
      ledgerAdded: 'Transaksi kas dicatat.',
      ledgerDeleted: 'Catatan kas dihapus.',
      settingsSaved: 'Pengaturan tersimpan.',
      dueReminderOn: 'Pengingat jatuh tempo aktif.',
      dueReminderOff: 'Pengingat jatuh tempo dimatikan.',
      reportDownloaded: 'Laporan diunduh ({file}).',
      reportFailed: 'Gagal membuat laporan.',
      roundingOff: 'Pembulatan dimatikan.',
      roundingSet: 'Pembulatan diatur ke Rp {step}.',
      backupRestored: 'Data dipulihkan dari backup.',
      accountCopied: 'Info rekening disalin.',
      unpaidListCopied: 'Daftar belum bayar disalin ke clipboard.',
      closeToastAria: 'Tutup notifikasi',
    },
  },
  en: {
    nav: {
      dashboard: 'Dashboard',
      members: 'Members',
      sync: 'Sync',
      settings: 'Settings',
      ledger: 'WiFi Cashbook',
      backToDashboard: 'Back to Dashboard',
      mainNavAria: 'Main navigation',
      mobileNavAria: 'Mobile navigation',
    },
    header: {
      hello: 'Hello',
      export: 'Export',
      exportPdfTitle: 'PDF Report (.pdf)',
      exportPdfSub: 'Period summary & billing table',
      exportExcelTitle: 'Excel Ledger (.xlsx)',
      exportExcelSub: 'SUM formulas & signature block',
      exportingPdf: 'Creating PDF...',
      exportingExcel: 'Creating Excel...',
      lightMode: 'Switch to light mode',
      darkMode: 'Switch to dark mode',
      newPeriod: '+ New Period',
      openPeriod: 'Open Period',
      cancel: 'Cancel',
      selectMonth: 'Select Month',
      saved: 'Saved',
      prevMonthAria: 'Previous month ([)',
      nextMonthAria: 'Next month (])',
    },
    intro: {
      skip: 'Skip',
    },
    dashboard: {
      perPersonLabel: 'SHARE PER PERSON',
      perPersonUnit: '/ person',
      addManual: '+ Add',
      importFile: 'Import File',
      quickAddShort: 'Add',
      quickImportShort: 'Import',
      quickCashbookShort: 'Cashbook',
      quickRemindShort: 'Remind',
      quickCopiedShort: 'Copied',
      roundingChipPrefix: 'Round Rp',
      roundingChipNone: 'Exact split',
      editBillBtn: 'Edit Bill',
      openCashbook: 'Open Cashbook',
      membersSectionTitle: 'Members Billing',
      participantsUnit: 'Members',
      roundShort500: 'Round 500',
      roundShort1000: 'Round 1k',
      totalBillLabel: 'Total Bill',
      peopleUnit: 'Members',
      roundingOverlineNone: 'ROUNDING • NONE',
      roundingOverlinePrefix: 'ROUNDING • RP',
      editBillTitle: 'Total Bill & Rounding',
      apply: 'Apply',
      collectedLabel: 'Collected',
      outstandingLabel: 'Remaining',
      cashShortLabel: 'Cash',
      statUnpaid: 'Unpaid',
      statUnpaidSub: 'people',
      statOverdue: 'Overdue',
      statOverdueSub: 'past due',
      statPartial: 'Partial',
      statPartialSub: 'partial',
      statPaid: 'Paid',
      statPaidSub: 'paid',
      progressTrendTitle: 'PROGRESS & TREND',
      trendTitle: '6-Month Trend',
      trendToggleShow: 'Show Trend',
      trendToggleHide: 'Hide Trend',
      cashCardTitle: 'WIFI CASH BALANCE',
      cashCardSub: 'Cashbook entries',
      quickRemindLabel: 'Quick Remind',
      copyUnpaidList: 'Copy Unpaid',
      copiedUnpaidList: 'Copied',
      dueBannerPrefix: 'Due Day',
      dueBannerOverdue: 'Overdue',
      filterAll: 'All',
      filterUnpaid: 'Unpaid',
      filterPartial: 'Partial',
      filterPaid: 'Paid',
      filterOverdue: 'Overdue',
      searchPlaceholder: 'Search name or org',
      colMember: 'MEMBER',
      colDue: 'DUE DATE',
      colAmount: 'AMOUNT',
      colStatus: 'STATUS & ACTION',
      dueDefault: 'Day',
      dueCustom: 'Custom Day',
      remainingLabel: 'Remaining',
      paidOnLabel: 'Paid',
      statusUnpaid: 'Unpaid',
      statusPartial: 'Partial',
      statusPaid: 'Paid',
      remindWa: 'Remind WA',
      addWaGhost: '+ Phone',
      save: 'Save',
      dpAmountLabel: 'Paid Amount (Rp)',
      dpNotesLabel: 'Notes (optional)',
      dpSave: 'Save Partial',
      emptyTitle: 'No WiFi members yet',
      emptyDesc: 'Add members manually or import a list from Excel, PDF, or schedule photo.',
      emptyFilter: 'No members match this filter.',
      showAll: 'Show All',
      progressAriaLabel: 'Bill collection progress',
      stickyFilterLate: 'Filter Late',
    },
    members: {
      title: 'Members & Devices',
      shortTitle: 'Members',
      registered: 'registered',
      active: 'Active',
      leave: 'On Leave',
      graduated: 'Finished',
      macCount: 'MAC',
      statTotalMembers: 'Total Members',
      statTotalDevices: 'Total Devices',
      searchPlaceholder: 'Search name, org, WA, or MAC',
      filterAll: 'All',
      slideDeleteAll: 'Slide to Delete All Members',
      devicesHeader: 'DEVICES',
      noDevicesCompact: '0 devices',
      addDeviceShort: '+ Device',
      noWaYet: '+ Phone',
      pausedOnLeave: 'Paused on leave',
      dueDefaultPrefix: 'Day',
      chatWa: 'Chat WA',
      fillWa: '+ Phone',
      emptyTitle: 'No members yet',
      emptyDesc: 'Add members manually or import from Excel, PDF, or a schedule photo.',
      emptyFilter: 'No members match your search.',
      deleteAllModalTitle: 'Delete All Members?',
      deleteAllModalDesc: 'All members and active period billing entries will be permanently removed.',
      deleteKeyword: 'DELETE',
      typeDeletePrompt: 'Type DELETE to confirm:',
      confirmDeleteAll: 'Delete All Members',
    },
    memberForm: {
      addTitle: 'Add Member',
      editTitle: 'Edit Member',
      closeAria: 'Close member dialog',
      fullNameLabel: 'Full Name *',
      fullNamePlaceholder: 'Member full name',
      waLabel: 'WhatsApp Number',
      waPlaceholder: '08...',
      instLabel: 'School / Organization',
      instPlaceholder: 'Optional',
      customDueLabel: 'Custom Due Day (1-31)',
      customDuePlaceholderPrefix: 'Default Day',
      customDueHintPrefix: 'Leave blank to use default due day (Day',
      statusLabel: 'Membership Status',
      statusActiveSub: 'Included in split',
      statusLeaveSub: 'Excluded',
      statusGraduatedSub: 'Left group',
      devicesTitle: 'Devices & MAC Address',
      addDeviceBtn: 'Add',
      noDevicesEmpty: 'No devices recorded.',
      deviceLabelPlaceholder: 'Label (e.g. ThinkPad)',
      deviceMacPlaceholder: 'AA:BB:CC:11:22:33',
      removeDeviceAria: 'Remove device',
      deleteBtn: 'Delete',
      deleteConfirmBtn: 'Confirm Delete?',
      closeBtn: 'Cancel',
      saveAndAddBtn: 'Save & Add Next',
      saveBtn: 'Save',
      savingBtn: 'Saving...',
      errNameRequired: 'Full name is required.',
      errDueRange: 'Custom due day must be between 1 and 31.',
      savedContinuePrefix: 'saved. Ready for next member.',
    },
    importModal: {
      title: 'Import Members',
      subtitle: 'Review names and WhatsApp numbers before saving.',
      rowsDetectedPrefix: 'rows detected.',
      closeAria: 'Close import dialog',
      checkingFile: 'Inspecting file...',
      processingFile: 'Processing file...',
      offlineProgressSuffix: 'processed locally',
      parseErrorFallback: 'Failed to read uploaded file.',
      saveErrorFallback: 'Failed to save members.',
      dropTitle: 'Drop or choose a file here',
      dropSub: 'Excel (.xlsx, .xls, .csv), schedule PDFs, or table photos (.jpg, .png, .webp)',
      pickFile: 'Choose File',
      manualTable: 'Enter Manually',
      formatHintLine: 'Supports Excel (.xlsx, .csv), schedule PDFs, or table photos.',
      selectAll: 'Select All',
      selectedOf: 'selected',
      duplicatesFound: 'duplicate(s)',
      includeInstTitle: 'Include Organization',
      includeInstSub: 'Keep school or org column',
      colSelect: 'Pick',
      colName: 'Full Name',
      colInst: 'Organization',
      colWa: 'WhatsApp',
      colStatus: 'Status',
      placeholderName: 'Member name',
      placeholderInst: 'Optional',
      placeholderWa: '08...',
      statusDuplicate: 'Duplicate',
      statusReady: 'Ready',
      statusSkipped: 'Skipped',
      dupWaExists: 'WA exists',
      dupWaRepeat: 'Duplicate WA',
      dupNameExists: 'Already exists',
      dupNameRepeat: 'Duplicate name',
      addManualRow: '+ Add Row',
      readyToSaveNote: 'member(s) ready to save',
      invalidNamesPrefix: '',
      invalidNamesSuffix: 'selected row(s) missing a name.',
      cancel: 'Cancel',
      saveSelected: 'Save Members',
      saving: 'Saving...',
      changeFile: 'Change File',
      showRaw: 'Raw Text',
      hideRaw: 'Hide Raw',
      rawImageTitle: 'Image Preview',
      rawTextTitle: 'Extracted Text',
      removeRowAria: 'Remove row',
    },
    sync: {
      title: 'Device Sync',
      subtitle: 'Local WiFi LAN & .netsplit transfer',
      modeABadge: 'LAN Host (.exe)',
      modeATitle: 'Local WiFi QR Pairing',
      modeASub: 'Point your phone camera in Sync to this QR code.',
      serverActive: 'Server Active',
      serverIdle: 'Ready to Start',
      ipPortLabel: 'LOCAL IP & PORT',
      pinLabel: '4-DIGIT PIN',
      lastLogLabel: 'LAN ACTIVITY',
      startHost: 'Start LAN Host',
      stopHost: 'Stop LAN Host',
      browserFallbackTitle: 'LAN Host runs inside the Windows app (.exe)',
      browserFallbackMsg:
        'In a web browser, use Join Host or share a .netsplit file on the right.',
      tauriHostGuide: 'Start LAN Host (port 8765) to display the pairing QR code.',
      localPrefix: 'Local',
      unitMembers: 'members',
      unitPeriods: 'periods',
      unitBills: 'bills',
      portAria: 'LAN Server Port',
      pinAria: '4-digit session PIN',
      shufflePinAria: 'Generate new PIN',
      modeBBadge: 'Join Host',
      modeBTitle: 'Connect to LAN Host',
      connectedTo: 'Connected to',
      readyToConnect: 'Waiting to Connect',
      hostIpLabel: 'HOST IP & PORT',
      sessionPinLabel: 'SESSION PIN',
      checkConn: 'Check Connection',
      checking: 'Checking...',
      scanQr: 'Scan QR',
      closeCam: 'Close Camera',
      diffHeader: 'CHANGES PREVIEW',
      diffMembers: 'Members',
      diffPayments: 'Payments',
      diffCash: 'Cashbook',
      diffLocal: 'Local',
      diffHost: 'Host',
      diffNew: 'new',
      diffUpdated: 'updated',
      mergeRecommended: 'Merge Latest',
      mergeRecommendedSub: 'Keep newest updates from both devices.',
      overwriteLocal: 'Overwrite Local',
      overwriteLocalSub: 'Replace all local data with Host copy.',
      syncNow: 'Sync Now',
      syncing: 'Syncing...',
      syncDonePrefix: 'Sync complete',
      modeCBadge: '.netsplit File',
      modeCTitle: 'Transfer .netsplit Package',
      modeCSub: 'Offline fallback across different networks or firewalls. Share via WA or USB.',
      exportSyncFile: 'Export .netsplit',
      importSyncFile: 'Import .netsplit',
      applySyncFile: 'Apply Package',
      mobileTabScan: 'Scan Host QR',
      mobileTabHost: 'Host Device',
      scanGuideTitle: 'Point camera at Host QR on Laptop (.exe)',
      scanGuideSub: 'Keep Phone and Laptop on the same WiFi network',
      localOverviewTitle: 'Local Storage & LAN Tips',
      localOverviewSub: 'All transfers run locally with zero cloud servers.',
      tipSameWifi: 'Keep Laptop (.exe) and Phone (.apk) on the same WiFi SSID.',
      tipFirewall: 'Allow port 8765 in Windows Firewall the first time you start LAN Host.',
      tipOfflineFile: 'If office WiFi isolates LAN clients, share a .netsplit file via WA or USB.',
    },
    settings: {
      title: 'Settings & About',
      shortTitle: 'Settings',
      profileTitle: 'Profile & Appearance',
      profileSub: 'Shown in the top greeting.',
      changePhoto: 'Change Photo',
      removePhoto: 'Remove',
      greetingNameLabel: 'Greeting Name',
      autoSaved: 'Saved',
      appearanceTitle: 'Appearance & Language',
      appLanguage: 'App Language',
      darkModeLabel: 'Dark Mode',
      introToggleLabel: 'Startup Intro',
      replayIntro: 'Replay',
      billingRulesTitle: 'Billing & WhatsApp',
      dueReminderLabel: 'Due Date Reminder',
      defaultDueLabel: 'Default Due Day',
      dueDayPrefix: 'Day',
      dueEveryMonth: 'monthly',
      roundingLabel: 'Round to WiFi Cash',
      waTemplateTitle: 'WhatsApp Template',
      waPreviewLabel: 'MESSAGE PREVIEW',
      resetTemplate: 'Reset default',
      paymentCardTitle: 'Payment & QRIS',
      paymentCardOverline: 'BANK ACCOUNT & QRIS',
      accountEmptyTab: 'Account not configured',
      notConfigured: 'Not configured',
      accountHolderPrefix: 'Holder:',
      copyAccount: 'Copy',
      copiedAccount: 'Copied',
      editAccount: 'Edit Account',
      doneEditAccount: 'Done',
      uploadQris: 'Upload QRIS',
      removeQris: 'Remove QRIS',
      enlargeQris: 'Enlarge',
      noQrisHint: 'No QRIS yet',
      backupTitle: 'Data, Reset & About',
      backupBtn: 'Backup .json',
      restoreBtn: 'Restore .json',
      countMembers: 'Members',
      countPeriods: 'Periods',
      countBills: 'Bills',
      countCash: 'Cash',
      dangerTitle: 'Reset Zone',
      dangerSub: 'Actions below permanently erase records on this device.',
      slideDeleteMembers: 'Slide to Delete All Members',
      slideResetApp: 'Slide to Erase All Data',
      resetModalTitle: 'Erase All Data?',
      resetBackupHint: 'Download a backup before resetting:',
      resetAckLabel: 'I understand all billing history, cashbook, and members will be permanently deleted.',
      resetKeyword: 'RESET',
      resetPromptPrefix: 'Type',
      resetPromptSuffix: 'to confirm:',
      resetNowBtn: 'Reset Now',
      resettingBtn: 'Resetting...',
      aboutSub: 'Local WiFi bill splitter & cashbook',
      devLabel: 'DEVELOPER',
      shortcutsTitle: 'Keyboard Shortcuts',
      shortcutSearch: 'Search',
      shortcutMonth: 'Switch month',
      shortcutTabs: 'Switch tabs',
    },
    ledger: {
      title: 'WiFi Cashbook',
      subtitle: 'Rounding surplus and manual cash entries.',
      balance: 'WiFi Cash Balance',
      fromRounding: 'Rounding Surplus',
      manualIn: 'Cash In',
      manualOut: 'Cash Out',
      inflowLabel: 'Inflow',
      outflowLabel: 'Outflow',
      addTitle: 'Record Cash Entry',
      typeLabel: 'Type',
      periodLabel: 'Period',
      amountLabel: 'Amount (Rp)',
      descLabel: 'Description',
      saveBtn: 'Save',
      historyTitle: 'Cashbook History',
      emptyHistory: 'No cashbook entries yet.',
      automaticTag: 'Auto',
      autoSurplusPrefix: 'Rounding surplus',
    },
    toasts: {
      periodOpened: 'Opened {label}.',
      memberSaved: '"{name}" saved.',
      memberUpdated: 'Updated "{name}".',
      memberDeleted: 'Member removed.',
      allMembersDeleted: 'All members & active bills removed.',
      factoryResetDone: 'All app data has been reset.',
      importedMembers: '{count} member(s) imported.',
      ledgerAdded: 'Cashbook entry recorded.',
      ledgerDeleted: 'Cashbook entry removed.',
      settingsSaved: 'Settings saved.',
      dueReminderOn: 'Due date reminders enabled.',
      dueReminderOff: 'Due date reminders disabled.',
      reportDownloaded: 'Report downloaded ({file}).',
      reportFailed: 'Failed to generate report.',
      roundingOff: 'Rounding disabled.',
      roundingSet: 'Rounding set to Rp {step}.',
      backupRestored: 'Data restored from backup.',
      accountCopied: 'Account copied to clipboard.',
      unpaidListCopied: 'Unpaid list copied to clipboard.',
      closeToastAria: 'Dismiss notification',
    },
  },
}
