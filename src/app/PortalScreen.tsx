import { useEffect, useRef, useState } from "react";
import PortalArtwork from "./PortalArtwork";
import ComicScene from "./ComicScene";
import RecordingScript from "./RecordingScript";
import MusicVolume from "./MusicVolume";
import AdventureTrail from "./AdventureTrail";
import { useNarrator, type NarratorVoice } from "./useNarrator";
import SuperDodoBrosStage from "./SuperDodoBrosStage";
import FireTigerComicStage from "./FireTigerComicStage";
import LightWorkshopComicStage from "./LightWorkshopComicStage";
import MarioBoardGame from "./MarioBoardGame";
import { clearPortalProgress, loadPortalProgress, savePortalProgress } from "./portalProgress";

const STORY_DEFAULT_VOICES: readonly NarratorVoice[] = ["Puck", "Fenrir", "Kore", "Puck"];
const VOICE_OPTIONS: readonly { id: NarratorVoice; label: string }[] = [
  { id: "Puck", label: "صوت دافئ" },
  { id: "Fenrir", label: "صوت مغامر" },
  { id: "Kore", label: "صوت هادي" },
];

const portals = [
  {
    title: "سوبر دودو · ماريو", english: "SUPER DODO BROS",
    opening: "جوه قبة المعمل المضيئة، لبس أدهم قبعة سوبر دودو الحمرا بحرف D، وبقى جاهز لمغامرة ماريو! ضحك وقال «يلا بينا نستكشف سرّ الفطر الأزرق!»",
    setup: "فوق المنصة اليمين، لمع الفطر الأزرق في إيده، وجنبه كومة صدفات كوبا الخضرا بتلمع. قال ماريو «فيه عشر بلورات مستنية تلاقيها يا بطل!»",
    question: "إزاي تبدأ مغامرة سوبر دودو؟",
    choices: [
      { label: "أجرّب الفطر الأزرق الأول", reply: "نور الفطر الأزرق حوالين دودو وبيّن أماكن المنصات السرية! ضحك ماريو وقال «برافو يا ذكي، كل تفصيلة بتفرق!»" },
      { label: "أستخدم صدفات كوبا في القفز", reply: "اتحرك دودو بسرعة مع صدفات كوبا الخضرا، وأول منصة نورت تحت رجليه! قال ماريو «يا سلام على الشجاعة!»" },
    ],
    ending: "المنصة الزرقا فتحت بوابة التحدي يا سوبر دودو! اتحرك ونطّ واجمع البلورات العشر عشان تفتح بوابة المعمل.",
  },
  {
    title: "النمر الناري", english: "FIRE TIGER",
    opening: "في ممر الرياح، حاول أدهم يطيّر طائرة شراعية، بس وقعت واتلخبط خيطها. حسّ إنه متضايق، وفجأة ظهرت حواليه خطوط نار دافية، واتحوّل في عالم المغامرة لنمر ناري!",
    setup: "سمع صوت النمر من جواه «الغضب إحساس طبيعي. خُد نفس بالراحة، وقول إيه اللي مضايقك». اتنفّس أدهم، وقال «أنا متضايق عشان الطيارة وقعت واتلخبط خيطها» وهديت النار شوية شوية.",
    question: "إيه اللي يساعد أدهم يرجع يجرّب بهدوء؟",
    choices: [
      { label: "أراقب الريح وآخد وقتي", reply: "تابع أدهم حركة الشرايط وهو بيتنفس بهدوء. النمر سمعه، والنار بقت خطوط دافية صغيرة." },
      { label: "أجرّب دفعة صغيرة", reply: "أطلق أدهم دفعة صغيرة بعد ما هدي. شاف الطيارة بتستجيب، وابتسم النمر الناري معاه." },
    ],
    ending: "جرّب أدهم تاني على مهله، فطارت الطيارة فوق ممر الرياح، وابتسم النمر الناري جواه. وجّه الطيارة جوه أربع حلقات، وجرّب تاني لو احتجت.",
  },
  {
    title: "مكارم الأخلاق", english: "KINDNESS WORKSHOP",
    opening: "في ورشة النور، شاف أدهم روبوت صغير واقف قدام كوبري ناقص. قال الروبوت «مش قادر أوصل للمرصد، ومحتاج مساعدة».",
    setup: "كان فيه خمس قطع للكوبري على الأرض. فهم أدهم إن الخير بيبدأ بسؤال بسيط: إزاي أساعدك؟ وقرر يسمع للروبوت ويشتغل معاه.",
    question: "إزاي تساعد الروبوت يبني الجسر؟",
    choices: [
      { label: "أبني قاعدة عريضة معاه", reply: "اختار أدهم والروبوت قاعدة واسعة. اتبادلوا القطع واتفقوا على ترتيبها، وكل واحد ساعد التاني." },
      { label: "أساعده يثبت الدعامة", reply: "سمع أدهم فكرة الروبوت عن الدعامة اللي في الجنب. جرّبوها سوا لحد ما القطع ثبتت كويس." },
    ],
    ending: "الخير بيكبر لما نشارك ونراعي غيرنا. ركّب القطع وعدّي الكوبري، وبعدها ساعد الروبوت في تحدي ذاكرة البلورات.",
  },
  {
    title: "سباق التيربو", english: "TURBO HIGHWAY",
    opening: "قدام أدهم ظهرت بوابة جديدة اسمها «الطريق السريع»! عربية تيربو خضرا بلهبين زرق مستنية عند خط البداية، والعملات الذهبية بتلمع على الأسفلت.",
    setup: "الطريق بيتغيّر من حارتين لتلاتة وأربعة! وفي المغامرة تلات عوالم: الطريق السريع الأخضر، الوادي الصخري، والمدينة العالية بمهابط الهليكوبتر.",
    question: "تحب تبدأ مغامرة السباق في أي طريق؟",
    choices: [
      { label: "الطريق السريع بالأشجار", reply: "اختار أدهم الطريق السريع الهادي! الأشجار الملونة والبيوت البنفسجي على الجنبين، وصندوق التطوير السري بيلمع قدامه!" },
      { label: "المدينة وأبراج الهليكوبتر", reply: "دخل أدهم وسط أبراج المدينة المضيئة! مهابط الهليكوبتر بتلمع على السطوح، والعملات بتترص في خطوط سريعة!" },
    ],
    ending: "خُد بالك من الشاحنات الصفرا والعربيات، واجمع العملات وصناديق التطوير السري قبل ما يخلص الوقت! يلا نطلق التيربو!",
  },
] as const;

const glossaries = [
  [{ name: "ماريو", description: "رفيق أدهم في وادي الفطر، يحب الاستكشاف والتجربة." }, { name: "أدهم", description: "بطل المغامرة، يختار طريقه بنفسه." }],
  [{ name: "النمر الناري", description: "هيئة خيالية تعبّر عن قوة مشاعر أدهم حين يغضب." }, { name: "أدهم", description: "يتعلم تهدئة نفسه قبل المحاولة التالية." }],
  [{ name: "الروبوت", description: "صديق صغير يحتاج مساعدة لعبور الجسر." }, { name: "أدهم", description: "يسمع لصديقه ويساعده في بناء الجسر." }],
  [{ name: "عربية التيربو", description: "عربية أدهم الخضراء السريعة بلهبين زرق وقدرات سرية." }, { name: "صندوق التطوير السري", description: "يمنحك صاروخ تيربو أو مغناطيس عملات أو درع حماية." }],
] as const;

export type PortalIndex = 0 | 1 | 2 | 3;

export function startPortalChallenge(
  stopNarration: () => void,
  clearProgress: () => void,
  enter: () => void,
  previewOnly: boolean,
): void {
  stopNarration();
  if (!previewOnly) clearProgress();
  enter();
}

const extraDetails = [
  "سرّ سوبر دودو: بص على نور الفطر الأزرق وخُد وقتك قبل ما تنط، كل قفزة فوق المنصة فرصة جديدة يا بطل!",
  "لما لاحظ أدهم إن قلبه بيدق بسرعة، حط إيده على صدره وعدّ أنفاسه بهدوء. حسّ إن عنده وقت يختار خطوته الجاية.",
  "شكر الروبوت أدهم، فسأله أدهم إذا كان محتاج حاجة تانية. قرروا يسيبوا علامات مضيئة للّي هيعدّي الجسر بعدهم.",
  "نصيحة السباق: لو أخدت صندوق التطوير السري أو صاروخ التيربو، عربيتك بتسرع وبتحميك وبتجمع العملات أسهل!",
] as const;

const recordingLines = portals.flatMap((portal, index) => [
  { id: `S${index + 1}-1`, text: portal.opening },
  { id: `S${index + 1}-2`, text: portal.setup },
  { id: `S${index + 1}-3`, text: portal.question },
  { id: `S${index + 1}-4a`, text: portal.choices[0].reply },
  { id: `S${index + 1}-4b`, text: portal.choices[1].reply },
  { id: `S${index + 1}-5`, text: portal.ending },
  { id: `S${index + 1}-extra`, text: extraDetails[index] },
]);

type Props = {
  initial: PortalIndex | null;
  previewOnly?: boolean;
  onBack: () => void;
  onEnter: (index: PortalIndex, choice: number) => void;
  onMissionChange: (index: PortalIndex | null) => void;
  musicEnabled: boolean;
  onMusicToggle: () => void;
  musicVolume: number;
  onMusicVolumeChange: (value: number) => void;
};

function textAt(index: PortalIndex, step: number, choice: number | null) {
  const portal = portals[index];
  return step === 0 ? portal.opening : step === 1 ? portal.setup : step === 2 ? portal.question
    : step === 3 && choice !== null ? portal.choices[choice].reply : portal.ending;
}

export default function PortalScreen({ initial, previewOnly = false, onBack, onEnter, onMissionChange, musicEnabled, onMusicToggle, musicVolume, onMusicVolumeChange }: Props) {
  const [selected, setSelected] = useState<PortalIndex | null>(initial);
  const [step, setStep] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [saved, setSaved] = useState(previewOnly ? null : loadPortalProgress);
  const [recap, setRecap] = useState(false);
  const [reflection, setReflection] = useState<number | null>(null);
  const [bookmarkMessage, setBookmarkMessage] = useState("");
  const [largeText, setLargeText] = useState(false);
  const [discussion, setDiscussion] = useState(false);
  const [marioView, setMarioView] = useState<"stage" | "comic" | "board">("stage");
  const [tigerView, setTigerView] = useState<"stage" | "comic">("stage");
  const [workshopView, setWorkshopView] = useState<"stage" | "comic">("stage");
  const defaultVoice = selected === null ? "Puck" : (STORY_DEFAULT_VOICES[selected] ?? "Puck");
  const narrator = useNarrator(previewOnly ? undefined : recordingLines, previewOnly, defaultVoice);
  const activePanel = useRef<HTMLDivElement>(null);
  const portal = selected === null ? null : portals[selected];
  const currentText = selected === null ? "" : textAt(selected, step, choice);

  useEffect(() => {
    if (!previewOnly && initial !== null) narrator.speak(portals[initial].opening);
  }, [initial, previewOnly]);

  useEffect(() => {
    if (!previewOnly && selected !== null) savePortalProgress({ portal: selected, step, choice });
  }, [previewOnly, selected, step, choice]);

  useEffect(() => {
    if (step > 0) activePanel.current?.scrollIntoView({
      block: "nearest",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }, [step]);

  useEffect(() => {
    if (selected === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName))) return;
      if (event.key === "ArrowLeft" && step > 0) { event.preventDefault(); previous(); }
      if (event.key === "ArrowRight" && step < 4 && step !== 2) { event.preventDefault(); next(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selected, step, choice]);

  const reveal = (text: string) => narrator.speak(text);
  const select = (index: PortalIndex) => {
    setDiscussion(false);
    setBookmarkMessage("");
    setRecap(false); setReflection(null);
    setDetailOpen(false);
    onMissionChange(index);
    setSelected(index); setStep(0); setChoice(null); reveal(portals[index].opening);
  };
  const next = () => {
    if (!portal || step >= 4 || step === 2) return;
    const nextStep = step + 1;
    setStep(nextStep);
    reveal(nextStep === 1 ? portal.setup : nextStep === 2 ? portal.question : portal.ending);
  };
  const choose = (index: number) => {
    if (!portal || step !== 2 || (index !== 0 && index !== 1)) return;
    setChoice(index); setStep(3); reveal(portal.choices[index].reply);
  };
  const backToPortals = () => {
    setDiscussion(false);
    setBookmarkMessage("");
    setRecap(false); setReflection(null);
    setDetailOpen(false);
    onMissionChange(null);
    narrator.stop();
    if (!previewOnly) setSaved(loadPortalProgress());
    setSelected(null); setStep(0); setChoice(null);
  };
  const resume = () => {
    setDetailOpen(false);
    if (!saved) return;
    onMissionChange(saved.portal);
    setSelected(saved.portal); setStep(saved.step); setChoice(saved.choice);
    reveal(textAt(saved.portal, saved.step, saved.choice));
  };
  const previous = () => {
    setDetailOpen(false);
    if (selected === null) return;
    if (step === 0) { backToPortals(); return; }
    const prior = step - 1;
    const priorChoice = prior <= 2 ? null : choice;
    setStep(prior); setChoice(priorChoice);
    reveal(textAt(selected, prior, priorChoice));
  };
  const reread = () => {
    setDetailOpen(false);
    if (selected === null) return;
    setStep(0);
    setChoice(null);
    setRecap(false); setReflection(null);
    reveal(portals[selected].opening);
  };
  const revisitChoice = () => {
    if (selected === null) return;
    setStep(2); setChoice(null); setReflection(null); setRecap(false);
    reveal(portals[selected].question);
  };

  const jumpToStep = (targetStep: number) => {
    if (selected === null) return;
    const clamped = Math.max(0, Math.min(4, targetStep));
    const nextChoice = clamped <= 2 ? null : choice;
    setDetailOpen(false);
    setStep(clamped);
    setChoice(nextChoice);
    reveal(textAt(selected, clamped, nextChoice));
  };

  if (selected === 0 && marioView === "board") {
    return (
      <MarioBoardGame
        previewOnly={previewOnly}
        onBack={() => setMarioView("stage")}
      />
    );
  }

  if (selected === 0 && marioView === "stage") {
    return (
      <SuperDodoBrosStage
        title={portals[0].title}
        step={step}
        choice={choice}
        currentText={currentText}
        choices={portals[0].choices}
        tipText={extraDetails[0]}
        narratorAvailable={narrator.available}
        narratorEnabled={narrator.enabled}
        narratorStatus={narrator.status}
        narratorVoice={narrator.voice}
        voiceOptions={VOICE_OPTIONS}
        musicEnabled={musicEnabled}
        previewOnly={previewOnly}
        onBackToPortals={backToPortals}
        onSwitchToComic={() => setMarioView("comic")}
        onToggleMusic={onMusicToggle}
        onToggleNarrator={() => narrator.toggle(currentText)}
        onPauseOrResume={narrator.pauseOrResume}
        onReplay={() => narrator.speak(currentText, true)}
        onStop={narrator.stop}
        onSelectVoice={(voice) => {
          narrator.setVoice(voice);
          narrator.speak(currentText, true, voice);
        }}
        onSpeakTip={() => narrator.speak(extraDetails[0], true)}
        onPrevious={previous}
        onNext={next}
        onChoose={choose}
        onRestart={reread}
        onPlayGame={() => startPortalChallenge(
          narrator.stop,
          clearPortalProgress,
          () => onEnter(0, choice ?? 0),
          previewOnly,
        )}
        onPlayBoardGame={() => {
          narrator.stop();
          setMarioView("board");
        }}
      />
    );
  }

  if (selected === 1 && tigerView === "stage") {
    return (
      <FireTigerComicStage
        title={portals[1].title}
        step={step}
        choice={choice}
        currentText={currentText}
        choices={portals[1].choices}
        tipText={extraDetails[1]}
        narratorAvailable={narrator.available}
        narratorEnabled={narrator.enabled}
        narratorStatus={narrator.status}
        narratorVoice={narrator.voice}
        voiceOptions={VOICE_OPTIONS}
        musicEnabled={musicEnabled}
        previewOnly={previewOnly}
        onBackToPortals={backToPortals}
        onSwitchToComic={() => setTigerView("comic")}
        onToggleMusic={onMusicToggle}
        onToggleNarrator={() => narrator.toggle(currentText)}
        onPauseOrResume={narrator.pauseOrResume}
        onReplay={() => narrator.speak(currentText, true)}
        onStop={narrator.stop}
        onSelectVoice={(voice) => {
          narrator.setVoice(voice);
          narrator.speak(currentText, true, voice);
        }}
        onSpeakTip={() => narrator.speak(extraDetails[1], true)}
        onJumpToStep={jumpToStep}
        onPrevious={previous}
        onNext={next}
        onChoose={choose}
        onRestart={reread}
        onPlayGame={() => startPortalChallenge(
          narrator.stop,
          clearPortalProgress,
          () => onEnter(1, choice ?? 0),
          previewOnly,
        )}
      />
    );
  }

  if (selected === 2 && workshopView === "stage") {
    return (
      <LightWorkshopComicStage
        title={portals[2].title}
        step={step}
        choice={choice}
        currentText={currentText}
        choices={portals[2].choices}
        tipText={extraDetails[2]}
        narratorAvailable={narrator.available}
        narratorEnabled={narrator.enabled}
        narratorStatus={narrator.status}
        narratorVoice={narrator.voice}
        voiceOptions={VOICE_OPTIONS}
        musicEnabled={musicEnabled}
        previewOnly={previewOnly}
        onBackToPortals={backToPortals}
        onSwitchToComic={() => setWorkshopView("comic")}
        onToggleMusic={onMusicToggle}
        onToggleNarrator={() => narrator.toggle(currentText)}
        onPauseOrResume={narrator.pauseOrResume}
        onReplay={() => narrator.speak(currentText, true)}
        onStop={narrator.stop}
        onSelectVoice={(voice) => {
          narrator.setVoice(voice);
          narrator.speak(currentText, true, voice);
        }}
        onSpeakTip={() => narrator.speak(extraDetails[2], true)}
        onJumpToStep={jumpToStep}
        onPrevious={previous}
        onNext={next}
        onChoose={choose}
        onRestart={reread}
        onPlayGame={() => startPortalChallenge(
          narrator.stop,
          clearPortalProgress,
          () => onEnter(2, choice ?? 0),
          previewOnly,
        )}
      />
    );
  }

  return <section className="portal-hall" dir="rtl" aria-label="المهمات السرية">
    <div className="portal-heading">
      <div><span className="eyebrow" dir="ltr">ADHAM LAB 11 · SECRET MISSIONS</span>
        <h1>{portal?.title ?? "المهمات السرية"}</h1>
        {!portal && <p>اختار واحدة من البوابات عشان تبدأ حكايتها.</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {selected === 0 && <button className="home-tool" onClick={() => setMarioView("stage")}>عرض 9:16 المتحرك</button>}
        {selected === 0 && <button className="home-tool" onClick={() => { narrator.stop(); setMarioView("board"); }}>اللعبة اللوحية</button>}
        {selected === 1 && <button className="home-tool" onClick={() => setTigerView("stage")}>عرض الكوميك التفاعلي</button>}
        {selected === 2 && <button className="home-tool" onClick={() => setWorkshopView("stage")}>عرض الكوميك التفاعلي</button>}
        <button className="home-tool" onClick={portal ? backToPortals : onBack}>← {portal ? "كل البوابات" : "القائمة"}</button>
      </div>
    </div>
    {!portal ? <>
      {saved && <button className="story-action portal-resume" onClick={resume}>▶ كمّل حكاية {portals[saved.portal].title} · {saved.step + 1}/5</button>}
      <nav className="portal-grid" aria-label="بوابات المغامرة">
      {portals.map((item, index) => <button key={item.english} className={`portal-card portal-${index}`} onClick={() => select(index as PortalIndex)}>
        <PortalArtwork scene={index as PortalIndex} />
        <span className="portal-card-label"><strong>{item.title}</strong><small dir="ltr">{item.english}</small><span>افتح البوابة ←</span></span>
      </button>)}
    </nav></> : <div className="portal-story">
      <div className="portal-story-content">
        <div className="narrator-tools">
          <span className="eyebrow" role="progressbar" aria-label="تقدم الحكاية" aria-valuemin={1} aria-valuemax={5} aria-valuenow={step + 1} aria-valuetext={`الجزء ${step + 1} من 5`}>الراوي · الجزء {step + 1} من 5</span>
          {selected === 0 && !previewOnly && <button className="home-tool" aria-pressed={musicEnabled} onClick={onMusicToggle}>{musicEnabled ? "♫ الموسيقى مفعّلة" : "♫ الموسيقى مكتومة"}</button>}
          {selected === 0 && !previewOnly && <MusicVolume value={musicVolume} onChange={onMusicVolumeChange} />}
          {narrator.available && <>
            <button className="home-tool" aria-pressed={narrator.enabled} onClick={() => narrator.toggle(currentText)}>{narrator.enabled ? "♪ الصوت مفعّل" : "♪ تشغيل الراوي"}</button>
            {(narrator.status === "speaking" || narrator.status === "paused") && <button className="home-tool" aria-label={narrator.status === "paused" ? "استكمل صوت الراوي" : "أوقف صوت الراوي مؤقتًا"} onClick={narrator.pauseOrResume}>{narrator.status === "paused" ? "▶ استكمل الصوت" : "Ⅱ إيقاف مؤقت"}</button>}
            <button className="home-tool" aria-label="أعد قراءة الجزء الحالي" onClick={() => narrator.speak(currentText, true)}>↻ اسمع تاني</button>
            <button className="home-tool" aria-label="أوقف صوت الراوي" onClick={narrator.stop}>■ أوقف القراءة</button>
            {VOICE_OPTIONS.map(option => (
              <button
                key={option.id}
                className="home-tool"
                aria-pressed={narrator.voice === option.id}
                onClick={() => { narrator.setVoice(option.id); narrator.speak(currentText, true, option.id); }}
              >
                {option.label}
              </button>
            ))}
          </>}
          <button className="home-tool" aria-pressed={largeText} onClick={() => setLargeText(!largeText)}>تكبير النص</button>
        </div>
        <p className="narrator-note" role="status" aria-live="polite">
          {narrator.status === "loading" ? "جاري تحضير الصوت المصري..." :
            narrator.status === "speaking" ? "الراوي بيحكي دلوقتي بالمصري" :
            narrator.status === "paused" ? "الراوي واقف مؤقت" :
            narrator.status === "error" ? "تعذر تشغيل الراوي" : narrator.available ? "الراوي المصري جاهز" : "القراءة الصوتية غير متاحة"}
        </p>
        <div className="narrator-note" role="group" aria-label="مساعدة التنقل">
          استخدم زري السابق والتالي، أو السهمين يمينًا ويسارًا من لوحة المفاتيح.
        </div>
        <AdventureTrail step={step} mission={selected!} />
        <details className="narrator-note">
          <summary>خريطة فصول الحكاية</summary>
          <ol>{["المشهد الأول", "اكتشاف الموقف", "القرار", "نتيجة القرار", "التحدي"].map((label, i) =>
            <li key={label} aria-current={i === step ? "step" : undefined}><span aria-hidden="true">{["◈", "✦", "◇", "✧", "⚑"][i]} </span>{i < step ? "✓ " : i === step ? "● " : ""}{label}</li>)}</ol>
        </details>
        <button className="home-tool" onClick={() => {
          try {
            if (previewOnly) setBookmarkMessage("علامات الحكاية لا تُحفظ في وضع المعاينة.");
            else {
              localStorage.setItem("adham-comic-bookmark-" + selected, JSON.stringify({ step, choice }));
              setBookmarkMessage("اتحفظت علامة عند الجزء الحالي.");
            }
          } catch { setBookmarkMessage("تعذر حفظ العلامة على الجهاز."); }
        }}>⚑ احفظ علامة هنا</button>
        <button className="home-tool" onClick={() => {
          try {
            const mark = JSON.parse(localStorage.getItem("adham-comic-bookmark-" + selected) ?? "null") as { step?: number; choice?: number | null } | null;
            if (!mark || !Number.isInteger(mark.step) || mark.step! < 0 || mark.step! > 4 ||
                !(mark.choice === null || mark.choice === 0 || mark.choice === 1) || (mark.step! >= 3 && mark.choice === null)) {
              setBookmarkMessage("مفيش علامة صالحة للحكاية دي."); return;
            }
            setStep(mark.step!); setChoice(mark.choice); setRecap(false); setReflection(null);
            reveal(textAt(selected!, mark.step!, mark.choice)); setBookmarkMessage("رجعنا للعلامة المحفوظة.");
          } catch { setBookmarkMessage("تعذر فتح العلامة."); }
        }}>↩ ارجع للعلامة</button>
        {bookmarkMessage && <p role="status" className="narrator-note">{bookmarkMessage}</p>}
        {choice !== null && <p className="narrator-note" role="status">قرارك في الحكاية · {portal.choices[choice].label}</p>}
        {(!narrator.available || narrator.status === "error") && <p className="narrator-note" role="status">تعذر تشغيل صوت الراوي في هذا المتصفح. تقدر تتابع النص هنا.</p>}
        {narrator.recordingStatus === "loading" && <p className="narrator-note" role="status">جاري تجهيز التسجيلات الصوتية…</p>}
        {step > 0 && <button className="home-tool" aria-expanded={recap} onClick={() => setRecap(!recap)}>{recap ? "إخفاء الملخص" : "ملخص ما فات"}</button>}
        {recap && <p className="narrator-note" role="status">{Array.from({ length: step }, (_, i) => textAt(selected!, i, choice)).join(" ")}</p>}
        <details className="narrator-note">
          <summary>شخصيات الحكاية</summary>
          <dl>{glossaries[selected!].map(person => <div key={person.name}><dt><strong>{person.name}</strong></dt><dd>{person.description}</dd></div>)}</dl>
        </details>
        <RecordingScript key={selected!} storyId={selected!} title={portal.title}
          lines={[portal.opening, portal.setup, portal.question, portal.choices[0].reply, portal.choices[1].reply, portal.ending, extraDetails[selected!]]}
          current={step === 3 ? (choice === 1 ? 4 : 3) : step === 4 ? 5 : step} />
        {recap && narrator.available && <button className="home-tool" onClick={() => narrator.speak(Array.from({ length: step }, (_, i) => textAt(selected!, i, choice)).join(" "), true)}>♪ اسمع الملخص</button>}
        <div className="comic-strip">
          {[portal.opening, portal.setup, portal.question, choice === null ? "" : portal.choices[choice].reply, portal.ending]
            .slice(0, step + 1).map((line, frame) => <div key={frame} ref={frame === step ? activePanel : undefined}
              className={`comic-panel comic-panel-${frame} ${frame === step ? "comic-current" : ""}`}>
              <ComicScene mission={selected!} frame={frame} choice={choice} />
              <p className="comic-caption" style={largeText ? { fontSize: "1.3rem" } : undefined} aria-live={frame === step ? "polite" : undefined}>
                {frame === 0 && <strong>الراوي · </strong>}
                {frame === 1 && <strong>{["ماريو والراوي", "النمر والراوي", "الراوي", "كابتن السباق"][selected!]} · </strong>}
                {frame === 2 && <strong>اختيارك · </strong>}
                {frame === 3 && <strong>نتيجة اختيارك: {portal.choices[choice ?? 0].label} · </strong>}
                {line}
              </p>
              {narrator.available && frame !== step && <button className="home-tool" aria-label={`اسمع المشهد ${frame + 1}`} onClick={() => narrator.speak(line, true)}>♪ اسمع المشهد</button>}
              <span className="comic-number" aria-hidden="true">{frame + 1}</span>
            </div>)}
        </div>
        {step >= 1 && <div className="narrator-note">
          <button className="secondary-action" aria-expanded={detailOpen} onClick={() => {
            setDetailOpen(!detailOpen);
            if (!detailOpen) narrator.speak(extraDetails[selected!]);
            else narrator.speak(currentText);
          }}>{detailOpen ? "إخفاء التفصيلة" : ["🔎 اسمع نصيحة ماريو", "🔎 اكتشف سرّ الهدوء", "🔎 اكتشف أثر المساعدة", "🔎 سرّ صندوق التطوير"][selected!]}</button>
          {detailOpen && <p aria-live="polite">{extraDetails[selected!]}</p>}
        </div>}
        <div className="story-choices comic-actions">
          <button className="secondary-action" aria-label="انتقل إلى الجزء السابق" disabled={step === 0} onClick={previous}>→ الجزء السابق</button>
          {step === 4 && <button className="secondary-action" onClick={reread}>↻ اقرأ الحكاية من البداية</button>}
          {step === 4 && <button className="secondary-action" onClick={revisitChoice}>جرّب اختيارًا آخر</button>}
          {step === 2 ? portal.choices.map((option, index) => <button className="story-action" key={option.label} onClick={() => choose(index)}>{option.label}</button>)
            : step === 4 ? <button className="story-action" onClick={() => startPortalChallenge(
              narrator.stop,
              clearPortalProgress,
              () => onEnter(selected!, choice ?? 0),
              previewOnly,
            )}>ابدأ التحدّي ▶</button>
            : <button className="story-action" aria-label="انتقل إلى الجزء التالي" onClick={next}>كمّل الحكاية ←</button>}
        </div>
        {step === 4 && <section aria-label="تأمل في الحكاية" className="narrator-note">
          <button className="home-tool" aria-expanded={discussion} onClick={() => setDiscussion(!discussion)}>{discussion ? "أخفِ سؤال النقاش" : "سؤال للنقاش مع الأسرة"}</button>
          {discussion && <p>{["لو قابلت ماريو، إيه أول مكان تحب تستكشفه معاه؟", "إيه اللي يساعدك تهدأ لما تحس بالغضب؟", "مين ممكن تساعده النهارده، وإزاي؟", "تحب تسابق في الطريق السريع ولا الوادي الصخري ولا المدينة؟"][selected!]}</p>}
          <p>إيه اللي حابب تفتكره من الحكاية؟</p>
          {[portal.choices[0].label, portal.choices[1].label].map((label, i) =>
            <button key={label} className="home-tool" aria-pressed={reflection === i} onClick={() => setReflection(i)}>{label}</button>)}
          {reflection !== null && <p role="status">فكرة جميلة. تقدر ترجع تقرأ الحكاية وتجرب اختيارًا تاني.</p>}
        </section>}
      </div>
    </div>}
  </section>;
}
