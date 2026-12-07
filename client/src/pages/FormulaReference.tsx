import type { ReactNode } from "react";
import { Link } from "wouter";
import {
  ArrowLeft,
  BookOpen,
  Calculator,
  ChevronRight,
  CircleDot,
  Compass,
  Languages,
  MapPin,
  Ruler,
  Sigma,
  Triangle,
} from "lucide-react";
import KaTeXRenderer from "@/components/KaTeXRenderer";
import { useLang } from "@/contexts/LangContext";

const palette = {
  ink: "#172033",
  navy: "#202b46",
  paper: "#f7f3e9",
  line: "#d9d1c0",
  cyan: "#1489a8",
  cyanSoft: "#dceff0",
  amber: "#c67a1e",
  amberSoft: "#f7e8ce",
  green: "#24745e",
  greenSoft: "#e1f0e9",
  rose: "#a84f55",
  roseSoft: "#f5e1e0",
  muted: "#667085",
};

type Copy = {
  eyebrow: string;
  title: string;
  subtitle: string;
  back: string;
  language: string;
  overview: string;
  conditionTitle: string;
  conditionText: string;
  triangle: string;
  trig: string;
  heron: string;
  coordinate: string;
  parameter: string;
  centers: string;
  triangleIntro: string;
  trigIntro: string;
  heronIntro: string;
  coordinateIntro: string;
  parameterIntro: string;
  centersIntro: string;
  centerCards: Array<{ name: string; description: string; formula: string; note: string }>;
  centreRelationsTitle: string;
  centreRelations: Array<{ title: string; description: string; formula: string }>;
  parameterCards: Array<{ title: string; description: string; formula: string }>;
  notes: Array<string>;
  captions: {
    included: string;
    opposite: string;
    validTriangle: string;
    semiperimeter: string;
    consecutive: string;
    altitude: string;
  };
};

const copy: Record<"zh" | "en", Copy> = {
  zh: {
    eyebrow: "DSE MATHEMATICS · M0",
    title: "DSE M0 三角學公式參考",
    subtitle: "收錄 M0 常用的三角形、三角學、座標、圖像變換及四心公式，適合作答前快速覆核。",
    back: "返回計算器",
    language: "English",
    overview: "快速索引",
    conditionTitle: "使用前先核對條件",
    conditionText: "先標示已知邊、對角及夾角。正弦定理的邊必須配對其對角；餘弦定理與 \u00bdab sin C 的 C 必須是 a、b 的夾角；海龍公式只適用於已知三邊的三角形。",
    triangle: "三角形基礎與面積",
    trig: "正弦定理與餘弦定理",
    heron: "海龍公式",
    coordinate: "座標三角形",
    parameter: "參數 k 與圖像變換",
    centers: "三角形四心",
    triangleIntro: "設三角形邊長 a、b、c 分別對應角 A、B、C，面積為 K，高為 h。",
    trigIntro: "先確認「邊—對角」或「兩邊及夾角」的對應關係，才選擇合適定理。",
    heronIntro: "當 a、b、c 三邊均已知時，先求半周界 s，便可直接求面積。",
    coordinateIntro: "頂點 P(x₁,y₁)、Q(x₂,y₂) 的公式，可用於求邊長、中點與斜率。",
    parameterIntro: "k 可保留為未知參數；未給定 k 時應保留代數式，不能錯誤化成固定小數。",
    centersIntro: "四心均建基於特定直線的交點；以下亦整理歐拉線、九點圓及角平分線的中心比例關係。",
    centerCards: [
      { name: "重心 G", description: "三條中線的交點；重心將每條中線按 2:1 分割（由頂點起計）。", formula: "G=\\left(\\frac{x_1+x_2+x_3}{3},\\frac{y_1+y_2+y_3}{3}\\right),\\quad AG:GM=2:1", note: "中線交點" },
      { name: "外心 O", description: "三邊垂直平分線的交點，到三個頂點等距；是外接圓圓心。", formula: "OA=OB=OC=R,\\quad K=\\frac{abc}{4R}", note: "垂直平分線交點" },
      { name: "內心 I", description: "三個內角平分線的交點，到三邊距離相等；是內切圓圓心。", formula: "K=rs,\\quad s=\\frac{a+b+c}{2}", note: "角平分線交點" },
      { name: "垂心 H", description: "三條高的交點；每條高均垂直於其對邊。", formula: "AH\\perp BC,\\quad BH\\perp CA,\\quad CH\\perp AB", note: "三高交點" },
    ],
    centreRelationsTitle: "歐拉線與中心比例",
    centreRelations: [
      { title: "歐拉線（非正三角形）", description: "外心、重心與垂心共線；重心把線段 OH 按 1:2 分割。", formula: "O,\\;G,\\;H\\text{ 共線},\\quad OG:GH=1:2" },
      { title: "九點圓圓心 N", description: "N 是 OH 的中點；九點圓半徑是外接圓半徑的一半。", formula: "N\\text{ 是 }OH\\text{ 的中點},\\quad ON=NH,\\quad R_9=\\frac{R}{2}" },
      { title: "歐拉公式", description: "R 為外接圓半徑，r 為內切圓半徑。", formula: "OI^2=R(R-2r)" },
      { title: "內心與角平分線定理", description: "若 A、I、D 共線，AD 平分內角 A，且 D 在線段 BC 上，則相鄰邊長的比例等於對邊分段的比例。", formula: "D\\in\\overline{BC},\\quad AD\\text{ 平分 }\\angle A\\quad\\Longrightarrow\\quad BD:DC=AB:AC" },
      { title: "正三角形特例", description: "四心重合，因此歐拉線沒有唯一方向。", formula: "O=G=H=I" },
    ],
    parameterCards: [
      { title: "一般變換式", description: "由 y=f(x) 變為 y=af(b(x-h))+k；a、b 控制伸縮及反射，h、k 控制平移。", formula: String.raw`y=af\bigl(b(x-h)\bigr)+k` },
      { title: "k 的垂直平移", description: "k 為常數：k>0 向上移 k 單位；k<0 向下移 |k| 單位。", formula: String.raw`y=f(x)+k\quad\Longrightarrow\quad (x,y)\mapsto(x,y+k)` },
      { title: "k 的橫向伸縮", description: "在 y=f(kx) 中，k 是 x 的係數；當 k<0 時還會關於 y 軸反射。", formula: String.raw`y=f(kx):\quad x\text{-scale factor}=\frac{1}{|k|}` },
    ],
    notes: [
      "已知兩邊及夾角：優先使用餘弦定理，再用面積公式。",
      "已知一對邊角與另一邊／角：使用正弦定理，留意 SSA 的可能情況。",
      "已知三邊：使用海龍公式求面積，或用餘弦定理求角。",
    ],
    captions: {
      included: "C 是 a 與 b 的夾角",
      opposite: "邊與其對角相配",
      validTriangle: "直角三角形",
      semiperimeter: "s 為半周界",
      consecutive: "兩點距離及中點",
      altitude: "h 為對應底邊的高",
    },
  },
  en: {
    eyebrow: "DSE MATHEMATICS · M0",
    title: "DSE M0 Trigonometry Formula Reference",
    subtitle: "A focused M0 guide to triangle trigonometry, coordinate geometry, graph transformations, and the four centres.",
    back: "Back to calculator",
    language: "繁體中文",
    overview: "Quick index",
    conditionTitle: "Check the conditions first",
    conditionText: "Identify the known sides, opposite angles, and included angle before choosing a formula. In the sine rule, each side must pair with its opposite angle. In the cosine rule and ½ab sin C, C is the included angle of a and b. Heron's formula requires all three sides.",
    triangle: "Triangle essentials & area",
    trig: "Sine rule & cosine rule",
    heron: "Heron's formula",
    coordinate: "Coordinate triangles",
    parameter: "Parameter k & graph transformations",
    centers: "The four centres",
    triangleIntro: "For a triangle, sides a, b, c are opposite angles A, B, C. Its area is K and an altitude is h.",
    trigIntro: "Confirm whether the data is side–opposite-angle information or two sides with their included angle before selecting a rule.",
    heronIntro: "When all three side lengths a, b, c are known, find the semiperimeter s first, then the area directly.",
    coordinateIntro: "For P(x₁,y₁) and Q(x₂,y₂), use these formulas for side lengths, midpoints, and slopes.",
    parameterIntro: "k may remain an unknown parameter; without a value for k, keep the algebraic expression instead of forcing a decimal answer.",
    centersIntro: "Each centre is defined as the intersection of special lines; the relationships below also summarise the Euler line, nine-point circle, and angle-bisector ratios.",
    centerCards: [
      { name: "Centroid G", description: "Intersection of the three medians. It divides each median in the ratio 2:1 from the vertex.", formula: "G=\\left(\\frac{x_1+x_2+x_3}{3},\\frac{y_1+y_2+y_3}{3}\\right),\\quad AG:GM=2:1", note: "intersection of medians" },
      { name: "Circumcenter O", description: "Intersection of perpendicular bisectors; equidistant from all three vertices and centre of the circumcircle.", formula: "OA=OB=OC=R,\\quad K=\\frac{abc}{4R}", note: "perpendicular-bisector intersection" },
      { name: "Incenter I", description: "Intersection of internal angle bisectors; equidistant from all three sides and centre of the incircle.", formula: "K=rs,\\quad s=\\frac{a+b+c}{2}", note: "angle-bisector intersection" },
      { name: "Orthocenter H", description: "Intersection of the three altitudes; each altitude is perpendicular to the opposite side.", formula: "AH\\perp BC,\\quad BH\\perp CA,\\quad CH\\perp AB", note: "altitude intersection" },
    ],
    centreRelationsTitle: "Euler line & centre ratios",
    centreRelations: [
      { title: "Euler line (non-equilateral triangle)", description: "The circumcenter, centroid, and orthocenter are collinear; the centroid divides OH in the ratio 1:2.", formula: "O,\\;G,\\;H\\text{ are collinear},\\quad OG:GH=1:2" },
      { title: "Nine-point centre N", description: "N is the midpoint of OH, and the nine-point circle has half the circumradius.", formula: "N\\text{ is the midpoint of }OH,\\quad ON=NH,\\quad R_9=\\frac{R}{2}" },
      { title: "Euler's relation", description: "R is the circumradius and r is the inradius.", formula: "OI^2=R(R-2r)" },
      { title: "Incenter & angle-bisector theorem", description: "If A, I, and D are collinear, AD bisects interior angle A, and D lies on BC, then the side ratio equals the ratio of the two segments on BC.", formula: "D\\in\\overline{BC},\\quad AD\\text{ bisects }\\angle A\\quad\\Longrightarrow\\quad BD:DC=AB:AC" },
      { title: "Equilateral special case", description: "All four centres coincide, so the Euler line has no unique direction.", formula: "O=G=H=I" },
    ],
    parameterCards: [
      { title: "General transformation", description: "From y=f(x) to y=af(b(x-h))+k: a and b control stretches/reflections, while h and k control translations.", formula: String.raw`y=af\bigl(b(x-h)\bigr)+k` },
      { title: "Vertical translation by k", description: "k is a constant: k>0 moves the graph up k units; k<0 moves it down |k| units.", formula: String.raw`y=f(x)+k\quad\Longrightarrow\quad (x,y)\mapsto(x,y+k)` },
      { title: "Horizontal scale involving k", description: "In y=f(kx), k is the coefficient of x; a negative k also reflects the graph in the y-axis.", formula: String.raw`y=f(kx):\quad x\text{-scale factor}=\frac{1}{|k|}` },
    ],
    notes: [
      "Two sides and the included angle: use the cosine rule, then the area formula when needed.",
      "A side–opposite-angle pair plus another side or angle: use the sine rule; be mindful of the SSA case.",
      "Three sides: use Heron's formula for area, or use the cosine rule to find an angle.",
    ],
    captions: {
      included: "C is the included angle of a and b",
      opposite: "match every side with its opposite angle",
      validTriangle: "right triangle",
      semiperimeter: "s is the semiperimeter",
      consecutive: "distance and midpoint",
      altitude: "h is the corresponding altitude",
    },
  },
};

function Formula({ latex, note }: { latex: string; note?: string }) {
  return (
    <div className="rounded-xl border px-3 py-3 sm:px-4" style={{ background: "#fffdf8", borderColor: palette.line }}>
      <KaTeXRenderer latex={latex} block className="overflow-x-auto text-[0.88rem] text-[#172033] sm:text-[0.98rem]" />
      {note ? <p className="mt-1 text-[11px] font-medium tracking-wide" style={{ color: palette.muted }}>{note}</p> : null}
    </div>
  );
}

function SectionTitle({ icon, tag, title, children }: { icon: ReactNode; tag: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start gap-3">
      <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: palette.cyanSoft, color: palette.cyan }}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="mb-0.5 text-[10px] font-bold tracking-[0.16em]" style={{ color: palette.cyan }}>{tag}</p>
        <h2 className="font-serif text-xl font-bold tracking-tight sm:text-2xl" style={{ color: palette.ink }}>{title}</h2>
        {children}
      </div>
    </div>
  );
}

function ReferenceCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border p-5 shadow-[0_10px_30px_rgba(34,45,66,0.06)] sm:p-6 ${className}`} style={{ background: "rgba(255,253,248,0.92)", borderColor: palette.line }}>
      {children}
    </section>
  );
}

export default function FormulaReference() {
  const { lang, setLang } = useLang();
  const c = copy[lang];
  const isZh = lang === "zh";
  const index = [c.triangle, c.trig, c.heron, c.coordinate, c.parameter, c.centers];

  return (
    <main className="formula-reference h-[100dvh] min-h-screen overflow-y-auto font-sans selection:bg-[#b8e1e8]" style={{ color: palette.ink, background: `radial-gradient(circle at 92% 3%, ${palette.cyanSoft} 0, transparent 25rem), radial-gradient(circle at 3% 30%, ${palette.amberSoft} 0, transparent 24rem), ${palette.paper}` }}>
      <header className="sticky top-0 z-20 border-b backdrop-blur-md" style={{ borderColor: "rgba(217,209,192,0.86)", background: "rgba(247,243,233,0.90)" }}>
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white shadow-sm" style={{ background: palette.navy }}>
              <Compass size={19} strokeWidth={2.2} />
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[11px] font-bold tracking-[0.13em]" style={{ color: palette.navy }}>DSE M0 · TRIANGLE</p>
              <p className="truncate text-[11px]" style={{ color: palette.muted }}>{isZh ? "公式參考" : "FORMULA REFERENCE"}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button type="button" onClick={() => setLang(isZh ? "en" : "zh")}
              className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors hover:bg-white sm:px-3"
              style={{ borderColor: palette.line, color: palette.navy }} aria-label={c.language}>
              <Languages size={15} /><span className="hidden sm:inline">{c.language}</span><span className="sm:hidden">{isZh ? "EN" : "中"}</span>
            </button>
            <Link href="/" className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-white transition-transform hover:-translate-y-px sm:px-3" style={{ background: palette.navy }}>
              <ArrowLeft size={15} /><span className="hidden sm:inline">{c.back}</span>
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 pb-14 pt-9 sm:px-6 sm:pt-14">
        <section className="mb-8 grid gap-5 lg:grid-cols-[1.35fr_0.65fr] lg:items-end">
          <div>
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-bold tracking-[0.16em]" style={{ color: palette.cyan, borderColor: "#b9dcdf", background: "rgba(255,253,248,0.7)" }}>
              <BookOpen size={13} /> {c.eyebrow}
            </div>
            <h1 className="max-w-3xl font-serif text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl" style={{ color: palette.navy }}>{c.title}</h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 sm:text-base" style={{ color: palette.muted }}>{c.subtitle}</p>
          </div>
          <nav aria-label={c.overview} className="grid grid-cols-2 gap-2 rounded-2xl border p-3 text-xs font-semibold sm:grid-cols-3 lg:grid-cols-2" style={{ borderColor: palette.line, background: "rgba(255,253,248,0.68)" }}>
            {index.map((item, itemIndex) => (
              <a key={item} href={`#section-${itemIndex}`} className="flex items-center justify-between rounded-lg px-2.5 py-2 transition-colors hover:bg-[#f0ece2]" style={{ color: palette.navy }}>
                <span>{item}</span><ChevronRight size={14} style={{ color: palette.cyan }} />
              </a>
            ))}
          </nav>
        </section>

        <div className="mb-6 flex gap-3 rounded-2xl border p-4 sm:p-5" style={{ borderColor: "#e8c487", background: palette.amberSoft }}>
          <Ruler className="mt-0.5 shrink-0" size={20} style={{ color: palette.amber }} />
          <div><h2 className="text-sm font-bold" style={{ color: palette.ink }}>{c.conditionTitle}</h2><p className="mt-1 text-sm leading-6" style={{ color: "#675433" }}>{c.conditionText}</p></div>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <ReferenceCard>
            <div id="section-0" className="scroll-mt-24" />
            <SectionTitle icon={<Triangle size={21} />} tag="TRIANGLE" title={c.triangle}><p className="mt-1 text-sm leading-6" style={{ color: palette.muted }}>{c.triangleIntro}</p></SectionTitle>
            <div className="grid gap-3">
              <Formula latex={String.raw`A+B+C=180^\circ`} />
              <Formula latex={String.raw`a^2+b^2=c^2`} note={c.captions.validTriangle} />
              <Formula latex={String.raw`K=\frac{1}{2}bh`} note={c.captions.altitude} />
              <Formula latex={String.raw`K=\frac{1}{2}ab\sin C`} note={c.captions.included} />
            </div>
          </ReferenceCard>

          <ReferenceCard>
            <div id="section-1" className="scroll-mt-24" />
            <SectionTitle icon={<Calculator size={21} />} tag="TRIGONOMETRY" title={c.trig}><p className="mt-1 text-sm leading-6" style={{ color: palette.muted }}>{c.trigIntro}</p></SectionTitle>
            <div className="grid gap-3">
              <Formula latex={String.raw`\frac{a}{\sin A}=\frac{b}{\sin B}=\frac{c}{\sin C}`} note={c.captions.opposite} />
              <Formula latex={String.raw`c^2=a^2+b^2-2ab\cos C`} note={c.captions.included} />
              <Formula latex={String.raw`\cos C=\frac{a^2+b^2-c^2}{2ab}`} note={c.captions.opposite} />
            </div>
          </ReferenceCard>

          <ReferenceCard>
            <div id="section-2" className="scroll-mt-24" />
            <SectionTitle icon={<Sigma size={21} />} tag="THREE SIDES" title={c.heron}><p className="mt-1 text-sm leading-6" style={{ color: palette.muted }}>{c.heronIntro}</p></SectionTitle>
            <div className="grid gap-3">
              <Formula latex={String.raw`s=\frac{a+b+c}{2}`} note={c.captions.semiperimeter} />
              <Formula latex={String.raw`K=\sqrt{s(s-a)(s-b)(s-c)}`} />
              <Formula latex={String.raw`K=\frac{1}{2}ab\sin C=\frac{abc}{4R}`} />
            </div>
          </ReferenceCard>

          <ReferenceCard>
            <div id="section-3" className="scroll-mt-24" />
            <SectionTitle icon={<MapPin size={21} />} tag="COORDINATE GEOMETRY" title={c.coordinate}><p className="mt-1 text-sm leading-6" style={{ color: palette.muted }}>{c.coordinateIntro}</p></SectionTitle>
            <div className="grid gap-3">
              <Formula latex={String.raw`PQ=\sqrt{(x_2-x_1)^2+(y_2-y_1)^2}`} note={c.captions.consecutive} />
              <Formula latex={String.raw`M=\left(\frac{x_1+x_2}{2},\frac{y_1+y_2}{2}\right)`} />
              <Formula latex={String.raw`m_{PQ}=\frac{y_2-y_1}{x_2-x_1},\quad m_1m_2=-1\ (\perp)`} />
            </div>
          </ReferenceCard>
        </div>

        <ReferenceCard className="mt-5">
          <div id="section-4" className="scroll-mt-24" />
          <SectionTitle icon={<CircleDot size={21} />} tag="TRIANGLE CENTRES" title={c.centers}><p className="mt-1 text-sm leading-6" style={{ color: palette.muted }}>{c.centersIntro}</p></SectionTitle>
          <div className="grid gap-4 md:grid-cols-2">
            {c.centerCards.map((centre, centreIndex) => {
              const cardColors = [palette.cyanSoft, palette.amberSoft, palette.greenSoft, palette.roseSoft];
              const accents = [palette.cyan, palette.amber, palette.green, palette.rose];
              return (
                <article key={centre.name} className="rounded-xl border p-4" style={{ background: cardColors[centreIndex], borderColor: accents[centreIndex] + "44" }}>
                  <div className="mb-2 flex items-center justify-between gap-3"><h3 className="text-base font-bold" style={{ color: palette.navy }}>{centre.name}</h3><span className="rounded-full bg-white/75 px-2 py-1 text-[10px] font-bold" style={{ color: accents[centreIndex] }}>{centre.note}</span></div>
                  <p className="min-h-12 text-sm leading-6" style={{ color: palette.muted }}>{centre.description}</p>
                  <div className="mt-3 rounded-lg bg-white/75 px-3 py-2"><KaTeXRenderer latex={centre.formula} block className="overflow-x-auto text-sm" /></div>
                </article>
              );
            })}
          </div>
          <div className="mt-5 border-t pt-5" style={{ borderColor: palette.line }}>
            <div className="mb-3 flex items-center gap-2"><div className="h-2 w-2 rounded-full" style={{ background: palette.cyan }} /><h3 className="font-serif text-lg font-bold" style={{ color: palette.navy }}>{c.centreRelationsTitle}</h3></div>
            <div className="grid gap-3 md:grid-cols-2">
              {c.centreRelations.map((relation, relationIndex) => (
                <article key={relation.title} className={`rounded-xl border p-4 ${relationIndex === c.centreRelations.length - 1 ? "md:col-span-2" : ""}`} style={{ borderColor: palette.line, background: "#fffdf8" }}>
                  <h4 className="text-sm font-bold" style={{ color: palette.navy }}>{relation.title}</h4>
                  <p className="mt-1 text-sm leading-6" style={{ color: palette.muted }}>{relation.description}</p>
                  <div className="mt-3 overflow-x-auto rounded-lg px-3 py-2" style={{ background: palette.cyanSoft }}><KaTeXRenderer latex={relation.formula} block className="min-w-max text-sm" /></div>
                </article>
              ))}
            </div>
          </div>
        </ReferenceCard>

        <section className="mt-5 rounded-2xl border p-5 sm:p-6" style={{ borderColor: palette.line, background: "rgba(255,253,248,0.88)" }}>
          <div className="mb-4 flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-xl" style={{ background: palette.cyanSoft, color: palette.cyan }}><BookOpen size={18} /></div><div><p className="text-[10px] font-bold tracking-[0.16em]" style={{ color: palette.cyan }}>M0 CHECKLIST</p><h2 className="font-serif text-xl font-bold" style={{ color: palette.ink }}>{isZh ? "選擇公式的快速流程" : "Quick formula selection"}</h2></div></div>
          <ol className="grid gap-3 md:grid-cols-3">{c.notes.map((note, noteIndex) => <li key={note} className="flex gap-3 rounded-xl border p-3" style={{ borderColor: palette.line, color: palette.muted }}><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: palette.navy }}>{noteIndex + 1}</span><span className="text-sm leading-6">{note}</span></li>)}</ol>
        </section>

        <footer className="mt-8 flex flex-col items-center justify-between gap-3 border-t pt-5 text-center text-xs sm:flex-row sm:text-left" style={{ borderColor: palette.line, color: palette.muted }}><span>{isZh ? "DSE M0 三角學計算器・公式參考" : "DSE M0 Trigonometry Calculator · Formula Reference"}</span><Link href="/" className="inline-flex items-center gap-1.5 font-semibold transition-colors hover:text-[#1489a8]" style={{ color: palette.navy }}>{c.back}<ArrowLeft size={13} /></Link></footer>
      </div>
    </main>
  );
}
