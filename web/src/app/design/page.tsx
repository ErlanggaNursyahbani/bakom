import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Download, Search } from "lucide-react";
import { LoginForm, MfaForm } from "@/components/auth/AuthForms";
import { AppShell } from "@/components/shell/AppShell";
import {
  AlignmentChip,
  BarList,
  BlufCard,
  BriefStatusChip,
  Button,
  ButtonLink,
  Card,
  Chip,
  Drawer,
  EmptyState,
  KPI,
  KPIRow,
  LevelChip,
  PageHeader,
  Reveal,
  SectionLegend,
  SentimentChip,
  SectionPanel,
  Skeleton,
  SourcePending,
  Sparkline,
  StatusChip,
  StepTabs,
  Table,
  Tabs,
  TierChip,
  Tooltip,
  type Column,
} from "@/components/ui";
import { first, type SearchParams } from "@/lib/page";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";
import { OverlayDemos } from "./Demos";

/**
 * Design gallery: every ui component in its states, inside the real shell. Development only, not linked.
 * All numbers below are placeholders for the gallery, not data.
 */
export const metadata: Metadata = { title: "Galeri desain" };

interface Row {
  key: string;
  name: string;
  vm: number;
  tier: "grey" | "gold" | "red";
  level: "waspada" | "siaga" | "krisis";
  kontra: number;
  trend: number[];
}

const ROWS: Row[] = [
  { key: "a", name: "Contoh isu A", vm: 81, tier: "red", level: "krisis", kontra: 71.4, trend: [52, 58, 61, 66, 70, 77, 81] },
  { key: "b", name: "Contoh isu B", vm: 68, tier: "gold", level: "siaga", kontra: 54.2, trend: [70, 69, 66, 64, 66, 67, 68] },
  { key: "c", name: "Contoh isu C dengan nama yang cukup panjang", vm: 47, tier: "grey", level: "waspada", kontra: 33, trend: [40, 41, 45, 44, 46, 47, 47] },
];

const COLUMNS: Column<Row>[] = [
  { key: "name", header: "Isu", render: (r) => <span className="font-semibold">{r.name}</span>, sortValue: (r) => r.name },
  { key: "vm", header: "VM", align: "right", render: (r) => <TierChip tier={r.tier} vm={r.vm} />, sortValue: (r) => r.vm },
  { key: "level", header: "Level", render: (r) => <LevelChip level={r.level} />, className: "hidden md:table-cell" },
  { key: "kontra", header: "% Kontra", align: "right", render: (r) => <span className="num">{r.kontra.toLocaleString("id-ID")}</span>, sortValue: (r) => r.kontra },
  {
    key: "trend",
    header: "7 hari",
    align: "right",
    className: "hidden sm:table-cell",
    render: (r) => <Sparkline values={r.trend} domain={[0, 100]} label={`VM 7 hari: ${r.trend[0]} ke ${r.trend.at(-1)}`} className="ml-auto text-fg-muted" />,
  },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="border-b border-line pb-2 text-md font-bold text-fg">{title}</h2>
      {children}
    </section>
  );
}

const SWATCHES = ["bg", "surface", "surface-2", "sunken", "accent", "brand", "gold", "orange", "blue", "positive", "negative", "neutral-mark", "nav-bg"];
const SERIES = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5"];
const SEQ = ["seq-1", "seq-2", "seq-3", "seq-4", "seq-5", "seq-6"];

export default async function DesignPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const sp = await searchParams;
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  const user = { id: "00000000-0000-0000-0000-000000000000", email: "contoh@bakom.test", name: "Contoh Pengguna", role: "admin" as const, mfaEnabled: true, active: true, mustChangePassword: false };
  const editions = [
    { date: "2026-10-20", asOf: null, statusLevel: "siaga" as const },
    { date: "2026-10-19", asOf: null, statusLevel: "waspada" as const },
  ];

  return (
    <AppShell user={user} editions={editions} theme={theme}>
      <PageHeader
        eyebrow="Galeri desain · bukan data"
        chips={<LevelChip level="siaga" />}
        title={
          <>
            Contoh kalimat kesimpulan: isu A naik ke Siaga, dan <span className="hl-negative">71% percakapan kontra</span>.
          </>
        }
        description="Setiap komponen di components/ui dalam semua keadaannya. Semua angka di halaman ini adalah contoh."
        meta="Data s.d. 07.00 WIB · contoh"
        actions={
          <>
            <Button variant="secondary" icon={<Search aria-hidden />}>
              Telusuri
            </Button>
            <Button icon={<Download aria-hidden />}>Unduh PDF</Button>
          </>
        }
      />

      <div className="space-y-12">
        <Section title="BLUF, langkah, panel (bahan halaman modul)">
          <BlufCard
            headingLevel={2}
            eyebrow="Senin, 20 Okt 2026 · data s.d. 07.00 WIB"
            title="Contoh kesimpulan: isu A memimpin Viral Meter; tiga isu berstatus Siaga."
            status={{ label: "Status nasional", value: "Siaga", tone: "orange", chip: <StatusChip tone="negative">L2 · 3 isu</StatusChip> }}
          >
            Dua atau tiga kalimat yang menjelaskan kesimpulan di atas. Semua angka di galeri ini contoh.
          </BlufCard>
          <StepTabs
            label="Alur brief"
            param="step"
            tabs={[
              { value: "ringkasan", label: "Ringkasan eksekutif" },
              { value: "media", label: "Media monitoring" },
              { value: "peta", label: "Peta isu · Viral Meter" },
              { value: "sentimen", label: "Sentimen" },
            ]}
          />
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <SectionPanel title="Contoh panel bagian" description="Judul + deskripsi kiri, meta/aksi kanan" meta="Sumber: contoh" actions={<Button size="sm" variant="secondary">Salin</Button>}>
              <SourcePending what="Survei persepsi publik" />
            </SectionPanel>
            <SectionPanel tone="cream" title="Panel sorotan (tone cream)" headingLevel={3}>
              <p className="text-sm text-fg-muted">Tint teal + glow untuk kesimpulan atau arahan. Satu per bagian.</p>
            </SectionPanel>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusChip tone="negative">Siaga · 20 Okt</StatusChip>
            <StatusChip tone="accent">Data 09.53 WIB</StatusChip>
            <StatusChip tone="gold">Waspada</StatusChip>
            <StatusChip tone="orange">Momen</StatusChip>
            <StatusChip tone="blue">Info</StatusChip>
            <StatusChip>Netral</StatusChip>
          </div>
        </Section>

        <Section title="KPI (KpiCard) · tone dan tier">
          <KPIRow>
            <KPI label="Isu level Siaga" value={3} unit="isu" delta={1} good="down" hint="vs 19 Okt" tone="alert" href="/design" />
            <KPI label="VM tertinggi" value={81} delta={4.2} good="down" hint="Contoh isu A" />
            <KPI label="Rata-rata % kontra" value={52.6} unit="%" delta={-3.1} good="down" />
            <KPI label="Score narasi" value={null} hint="Belum ada data" />
          </KPIRow>
          <KPIRow>
            <KPI label="Tiga sel (mobile: sel terakhir melebar)" value={18460} delta={0} good="none" tone="accent" />
            <KPI label="VM tier Sedang" value={66} tier="gold" />
            <KPI label="String siap format" value="91,9" unit="%" tone="positive" adornment={<Chip tone="positive" dot>Naik</Chip>} />
          </KPIRow>
        </Section>

        <Section title="Tombol">
          <div className="flex flex-wrap items-center gap-2">
            <Button>Utama</Button>
            <Button variant="secondary">Sekunder</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Hapus</Button>
            <Button size="sm">Kecil</Button>
            <Button disabled>Nonaktif</Button>
            <Button loading>Menyimpan</Button>
            <ButtonLink href="/design" variant="secondary">
              Tautan
            </ButtonLink>
          </div>
          <OverlayDemos />
        </Section>

        <Section title="Chip status">
          <div className="flex flex-wrap gap-2">
            <TierChip tier="grey" vm={48} />
            <TierChip tier="gold" vm={66} />
            <TierChip tier="red" vm={81} />
            <TierChip tier={null} />
            <LevelChip level="waspada" />
            <LevelChip level="siaga" />
            <LevelChip level="krisis" />
            <AlignmentChip alignment="sejalan" />
            <AlignmentChip alignment="perlu_diselaraskan" />
            <AlignmentChip alignment="menekan" />
            <AlignmentChip alignment="netral" />
            <SentimentChip sentiment="positif" />
            <SentimentChip sentiment="netral" />
            <SentimentChip sentiment="negatif" />
            <BriefStatusChip status="draft" />
            <BriefStatusChip status="in_review" />
            <BriefStatusChip status="published" />
            <Chip tone="brand">Brand</Chip>
            <Chip tone="accent" dot>Aksen</Chip>
            <Chip tone="orange" dot>Oranye</Chip>
            <Chip tone="blue" dot>Biru</Chip>
          </div>
        </Section>

        <Section title="Kartu, legenda, peringkat">
          <div className="grid gap-6 lg:grid-cols-3">
            <Card
              className="lg:col-span-2"
              title="Contoh tren VM"
              description="7 hari terakhir · semua kanal"
              meta="Sumber: contoh"
              actions={<Tabs label="Rentang" param="range" variant="segmented" tabs={[{ value: "7", label: "7 hari" }, { value: "30", label: "30 hari", count: 2 }]} />}
            >
              <SectionLegend
                className="mb-4"
                items={[
                  { label: "Positif", color: "var(--positive)" },
                  { label: "Netral", color: "var(--neutral-mark)" },
                  { label: "Negatif", color: "var(--negative)" },
                  { label: "Ambang 72", color: "var(--line-strong)", shape: "dash" },
                ]}
              />
              <div className="flex flex-wrap gap-6">
                {SERIES.map((s) => (
                  <Sparkline key={s} values={[3, 5, 4, 7, 6, 9, 8]} label={`Contoh seri ${s}`} width={120} height={36} className="text-fg" />
                ))}
              </div>
            </Card>
            <Card tone="cream" eyebrow="Arahan P1" title="Contoh arahan untuk K/L terkait" headingLevel={3}>
              <p className="text-sm text-fg-muted">Panel sorotan untuk kesimpulan dan saran. Satu per bagian.</p>
            </Card>
          </div>
          <Card title="Contoh peringkat media" padded>
            <BarList
              label="Contoh peringkat"
              items={[
                { key: "1", label: "Media A", value: 128, href: "/design", sublabel: "nasional" },
                { key: "2", label: "Media B", value: 96, color: "var(--chart-2)" },
                { key: "3", label: "Media C", value: null },
              ]}
            />
          </Card>
        </Section>

        <Section title="Tab">
          <Tabs label="Contoh tab" tabs={[{ value: "semua", label: "Semua", count: 12 }, { value: "siaga", label: "Siaga", count: 3 }, { value: "arsip", label: "Arsip" }]} />
        </Section>

        <Section title="Tabel (urut, baris bertanda, tautan baris)">
          <Table
            caption="Contoh tabel isu"
            columns={COLUMNS}
            rows={ROWS}
            rowKey={(r) => r.key}
            rowHref={(r) => `/design?drawer=${r.key}`}
            rowTone={(r) => (r.level === "krisis" ? "negative" : undefined)}
            sort={first(sp.sort)}
          />
          <Table caption="Contoh tabel padat" columns={COLUMNS.slice(0, 2)} rows={ROWS} rowKey={(r) => r.key} dense sortParam="s2" sort={first(sp.s2)} />
        </Section>

        <Section title="Kosong, galat, memuat, tooltip">
          <div className="grid gap-4 md:grid-cols-2">
            <EmptyState description="Data masuk setiap pagi. Pilih edisi lain di bilah atas." />
            <EmptyState tone="error" title="Gagal memuat data" description="Coba lagi. Jika berulang, hubungi administrator." action={<Button variant="secondary" size="sm">Coba lagi</Button>} />
          </div>
          <div className="space-y-3">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-24 w-full" />
          </div>
          <Tooltip content="Viral Meter 0–100">
            <button type="button" className="rounded-[var(--radius-sm)] text-sm font-semibold text-fg underline decoration-dotted">
              Apa itu VM?
            </button>
          </Tooltip>
        </Section>

        <Section title="Token warna">
          <Reveal className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {SWATCHES.map((t) => (
              <div key={t} className="overflow-hidden rounded-[var(--radius-sm)] border border-line">
                <div className="h-12" style={{ background: `var(--${t})` }} />
                <p className="meta bg-surface px-2 py-1.5">{t}</p>
              </div>
            ))}
          </Reveal>
          <div className="flex flex-wrap gap-6">
            <div>
              <p className="meta mb-2">Kategori</p>
              <div className="flex">{SERIES.map((t) => <span key={t} className="h-6 w-10" style={{ background: `var(--${t})` }} />)}</div>
            </div>
            <div>
              <p className="meta mb-2">Sekuensial (heatmap)</p>
              <div className="flex">{SEQ.map((t) => <span key={t} className="h-6 w-10" style={{ background: `var(--${t})` }} />)}</div>
            </div>
          </div>
        </Section>

        <Section title="Formulir masuk & MFA">
          <div className="grid gap-6 md:grid-cols-2">
            <Card title="Masuk">
              <LoginForm initialError="Email atau kata sandi salah." />
            </Card>
            <Card title="Verifikasi">
              <MfaForm />
            </Card>
          </div>
        </Section>
      </div>

      {sp.drawer && (
        <Suspense>
          <Drawer closeHref="/design" eyebrow="Isu · Detail" title={`Contoh detail baris ${first(sp.drawer)}`} headerExtra={<LevelChip level="krisis" />}>
            <p className="text-base text-fg-muted">Drawer berbasis URL (?drawer=…), ditutup dengan kembali ke daftar.</p>
          </Drawer>
        </Suspense>
      )}
    </AppShell>
  );
}
