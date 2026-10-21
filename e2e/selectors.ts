/**
 * Every UI label the suite relies on, in one place.
 * CONFIRMED = copied from code that exists today (foundation). TODO = best guess for a page that is
 * still a placeholder; the integration agent adjusts the value here once the page is built.
 */
export const S = {
  // CONFIRMED: web/src/components/auth/AuthForms.tsx, app/(auth)/*
  login: {
    email: "Email",
    password: "Kata sandi",
    submit: "Masuk",
    badCredentials: "Email atau kata sandi salah.",
  },
  mfa: {
    code: "Kode 6 digit",
    verify: "Verifikasi",
    enable: "Aktifkan MFA",
    setupHeading: "Aktifkan verifikasi dua langkah",
    verifyHeading: "Verifikasi dua langkah",
    manualKeyHint: "Tidak bisa memindai? Masukkan kunci ini:",
    badCode: /Kode (tidak valid|tidak cocok)/,
  },
  // CONFIRMED: web/src/components/shell/ProfileMenu.tsx, app/not-found.tsx, components/Placeholder.tsx
  shell: { accountMenu: "Menu akun", logout: "Keluar" },
  notFound: "Halaman tidak ditemukan",
  placeholder: "Halaman sedang dibangun",

  // CONFIRMED (integration): /laporan, /laporan/[id]
  brief: {
    createFromEdition: /Buat (draf|laporan|brief)/i,
    save: /^Simpan/i,
    submit: /Ajukan/i,
    approve: /Setujui/i,
    publish: /Terbitkan/i,
    confirm: /^(Ya|Konfirmasi|Setujui|Terbitkan|Ajukan)/i, // confirm button inside a <Dialog>
    publishedChip: "Terbit",
    fourEyesError: /(4|empat)[ -]mata|penyunting terakhir|tidak dapat menyetujui/i,
  },

  // CONFIRMED (integration): /admin/pengguna — actions live in the row's drawer
  admin: {
    addUser: /Tambah pengguna/i,
    name: /^Nama/i,
    email: /^Email/i,
    password: /Kata sandi/i,
    role: /^Peran/i,
    roleUserOption: /Pengguna|user/i,
    saveUser: /^(Simpan|Buat|Tambah)/i,
    editUser: /^(Ubah|Edit)/i,
    deactivate: /Nonaktifkan/i,
    confirm: /^(Ya|Konfirmasi|Nonaktifkan|Simpan)/i,
  },

  // CONFIRMED (integration): /admin/log, /admin/kesehatan
  audit: {
    verifyChain: /Verifikasi rantai/i,
    chainOk: /^Utuh\b/, // CONFIRMED: components/admin/VerifyChainButton.tsx ("Utuh · N entri")
    // How an action may be shown in the log table (raw code or an Indonesian label).
    action: {
      "user.create": /user\.create|pengguna dibuat|buat pengguna/i,
      "user.deactivate": /user\.deactivate|dinonaktifkan|nonaktifkan pengguna/i,
    },
  },
} as const;
