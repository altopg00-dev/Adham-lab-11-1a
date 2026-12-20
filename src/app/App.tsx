import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { updateBestShards } from "../game/rules";
import type { AdhamScene, AdhamSceneSnapshot } from "../game/scenes/AdhamScene";
import { loadProgress, saveProgress, loadCheckpoint, saveCheckpoint, clearCheckpoint, subscribeCheckpoint, type GameProgress, type AdventureCheckpoint, type AdventureScreen } from "../storage/progress";
import { ADHAM_MVP_STORY, StoryEngine } from "../content/story";
import LazyFeature from "./LazyFeature";
const BridgeBuilderMiniGame = lazy(() => import("./BridgeBuilderMiniGame"));
const PatternMiniGame = lazy(() => import("./PatternMiniGame"));
const SequenceMiniGame = lazy(() => import("./SequenceMiniGame"));
const WindGliderMiniGame = lazy(() => import("./WindGliderMiniGame"));
import SceneBackdrop from "./SceneBackdrop";
import ChapterProgress from "./ChapterProgress";
import TouchControls from "./TouchControls";
import { useGameSound } from "./useGameSound";
import MainLabHub from "./MainLabHub";
import type { PortalIndex } from "./PortalScreen";
const PortalScreen = lazy(() => import("./PortalScreen"));
import { useAdventureMusic } from "./useAdventureMusic";
import MusicVolume from "./MusicVolume";
const CarGarage = lazy(() => import("./CarGarage"));
const CreatorStudio = lazy(() => import("./CreatorStudio"));
const CircuitPuzzleMiniGame = lazy(() => import("./CircuitPuzzleMiniGame"));
const VisualPreviewHub = lazy(() => import("./VisualPreviewHub"));
const BirthdayStage = lazy(() => import("./BirthdayStage"));
const VisualVaultStage = lazy(() => import("./VisualVaultStage"));
const LogicCoreStage = lazy(() => import("./LogicCoreStage"));
const InventionGalleryStage = lazy(() => import("./InventionGalleryStage"));
const TurboHighwayMiniGame = lazy(() => import("./TurboHighwayMiniGame"));

const EMPTY_PROGRESS: GameProgress = { bestShards: 0, completed: false };
type Screen = "intro" | "portals" | "garage" | "studio" | "birthday" | "visual-vault" | "logic-core" | "gallery" | "highway-game" | AdventureScreen;
type LockableScreenOrientation = ScreenOrientation & { lock?: (orientation: "portrait") => Promise<void> };

function GameApp() {
  const sound = useGameSound();
  const music = useAdventureMusic();
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<AdhamScene | null>(null);
  const pendingSceneSnapshotRef = useRef<AdhamSceneSnapshot | undefined>(undefined);
  const pendingSaveRef = useRef<GameProgress | null>(null);
  const savedSinceMountRef = useRef(false);
  const [shards, setShards] = useState(0);
  const [progress, setProgress] = useState<GameProgress>(EMPTY_PROGRESS);
  const [ready, setReady] = useState(false);
  const [saveAvailable, setSaveAvailable] = useState(true);
  const [retryAvailable, setRetryAvailable] = useState(false);
  const [gameLoadError, setGameLoadError] = useState(false);
  const [gameAttempt, setGameAttempt] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenMessage, setFullscreenMessage] = useState("");
  const storyRef = useRef(new StoryEngine(ADHAM_MVP_STORY));
  const [screen, setScreen] = useState<Screen>("intro");
  const [portalInitial, setPortalInitial] = useState<PortalIndex | null>(null);
  const [storyNode, setStoryNode] = useState(storyRef.current.getCurrentNode());
  const [strengthBadge, setStrengthBadge] = useState<string | null>(null);
  const [windRoute, setWindRoute] = useState<"watch" | "gust">("watch");
  const [bridgeApproach, setBridgeApproach] = useState<"wide-base" | "side-brace">("wide-base");
  const [highwayTheme, setHighwayTheme] = useState<"highway" | "canyon" | "city">("highway");
  const [checkpoint, setCheckpoint] = useState<AdventureCheckpoint | null>(null);
  const [checkpointError, setCheckpointError] = useState(false);

  useEffect(() => {
    const syncFullscreen = () => {
      const fullscreen = Boolean(document.fullscreenElement);
      setIsFullscreen(fullscreen);
      if (!fullscreen) window.screen.orientation?.unlock();
    };
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        window.screen.orientation?.unlock();
        setFullscreenMessage("");
        return;
      }

      await document.documentElement.requestFullscreen();
      const orientation = window.screen.orientation as LockableScreenOrientation | undefined;
      if (orientation && typeof orientation.lock === "function") {
        try {
          await orientation.lock("portrait");
          setFullscreenMessage("تم ملء الشاشة وتثبيت الوضع الطولي.");
        } catch {
          setFullscreenMessage("تم ملء الشاشة. جرّب تدوير الهاتف للوضع الطولي لأفضل تجربة.");
        }
      } else {
        setFullscreenMessage("تم ملء الشاشة. الوضع الأفقي متاح إذا احتجت مساحة أكبر.");
      }
    } catch {
      setFullscreenMessage("المتصفح لم يسمح بملء الشاشة؛ تقدر تكمل اللعب بالوضعين.");
    }
  };

  const persistProgress = (next: GameProgress) => {
    savedSinceMountRef.current = true;
    pendingSaveRef.current = next;
    void saveProgress(next).then(() => {
      if (pendingSaveRef.current === next) pendingSaveRef.current = null;
      const hasPendingSave = pendingSaveRef.current !== null;
      setSaveAvailable(!hasPendingSave);
      setRetryAvailable(hasPendingSave);
    }).catch(() => {
      setSaveAvailable(false);
      setRetryAvailable(true);
    });
  };

  const retrySave = () => {
    const pending = pendingSaveRef.current;
    if (!pending) return;
    void saveProgress(pending).then(() => {
      if (pendingSaveRef.current === pending) pendingSaveRef.current = null;
      const hasPendingSave = pendingSaveRef.current !== null;
      setSaveAvailable(!hasPendingSave);
      setRetryAvailable(hasPendingSave);
    }).catch(() => {
      setSaveAvailable(false);
      setRetryAvailable(true);
    });
  };

  useEffect(() => {
    let active = true;
    let checkpointRead = 0;
    const syncCheckpoint = () => {
      const request = ++checkpointRead;
      void loadCheckpoint().then((saved) => {
        if (!active || request !== checkpointRead) return;
        setCheckpoint(saved && Object.hasOwn(ADHAM_MVP_STORY.nodes, saved.nodeId) ? saved : null);
      });
    };
    syncCheckpoint();
    const unsubscribeCheckpoint = subscribeCheckpoint(() => syncCheckpoint());
    void loadProgress().then((loaded) => {
      if (!active || savedSinceMountRef.current) return;
      if (loaded.status === "ok") {
        setProgress(loaded.progress);
        setSaveAvailable(true);
      } else {
        setSaveAvailable(false);
      }
    });
    return () => { active = false; unsubscribeCheckpoint(); };
  }, []);

  useEffect(() => {
    if (
      screen === "intro" ||
      screen === "portals" ||
      screen === "garage" ||
      screen === "studio" ||
      screen === "birthday" ||
      screen === "visual-vault" ||
      screen === "logic-core" ||
      screen === "gallery" ||
      screen === "highway-game" ||
      screen === "ending"
    ) return;
    let active = true;
    const next: AdventureCheckpoint = {
      screen, nodeId: storyNode.id, strengthBadge, windRoute, bridgeApproach,
    };
    void saveCheckpoint(next).then(() => {
      if (active) { setCheckpoint(next); setCheckpointError(false); }
    }).catch(() => { if (active) setCheckpointError(true); });
    return () => { active = false; };
  }, [screen, storyNode.id, strengthBadge, windRoute, bridgeApproach]);

  const resumeAdventure = () => {
    if (!checkpoint) return;
    if (!Object.hasOwn(ADHAM_MVP_STORY.nodes, checkpoint.nodeId)) {
      setCheckpoint(null);
      setCheckpointError(true);
      return;
    }
    if (checkpoint.screen === "playing" || checkpoint.screen === "mini-game") music.start();
    storyRef.current = new StoryEngine(ADHAM_MVP_STORY, checkpoint.nodeId);
    setStoryNode(storyRef.current.getCurrentNode());
    setStrengthBadge(checkpoint.strengthBadge);
    setWindRoute(checkpoint.windRoute);
    setBridgeApproach(checkpoint.bridgeApproach);
    pendingSceneSnapshotRef.current = undefined;
    setShards(0);
    setScreen(checkpoint.screen);
  };

  useEffect(() => {
    if (screen !== "playing") return;

    let active = true;
    let game: import("phaser").Game | undefined;
    const orientation = window.matchMedia("(orientation: portrait)");
    const handleOrientationChange = () => {
      pendingSceneSnapshotRef.current = sceneRef.current?.getSnapshot() ?? pendingSceneSnapshotRef.current;
      setGameAttempt((attempt) => attempt + 1);
    };
    orientation.addEventListener("change", handleOrientationChange);
    setReady(false);
    setGameLoadError(false);

    const initialize = async () => {
      const [{ default: Phaser }, { createGameConfig }] = await Promise.all([
        import("phaser"),
        import("../game/config"),
      ]);

      // Read the existing save before gameplay can emit any save events.
      // If the read fails, gameplay remains available but writes stay disabled.
      const loaded = await loadProgress();
      if (!active) return;

      const canSave = loaded.status === "ok";
      const initialProgress = canSave ? loaded.progress : EMPTY_PROGRESS;
      setProgress(initialProgress);
      setSaveAvailable(canSave);

      if (!hostRef.current) return;
      const snapshot = pendingSceneSnapshotRef.current;
      game = new Phaser.Game(createGameConfig(hostRef.current, snapshot));
      game.events.once("ready", () => {
        if (!active) game?.destroy(true);
      });
      game.events.on("adham-load-error", () => {
        if (active) setGameLoadError(true);
      });

      game.events.once("adham-scene-ready", (scene: AdhamScene) => {
        if (!active) return;
        pendingSceneSnapshotRef.current = undefined;
        sceneRef.current = scene;
        setReady(true);

        scene.events.on("score", (score: number) => {
          if (!active) return;
          sound.play("collect");
          setShards(score);
          setProgress((previous) => {
            const next = {
              ...previous,
              bestShards: updateBestShards(previous.bestShards, score),
            };
            if (canSave) persistProgress(next);
            return next;
          });
        });

        scene.events.on("complete", () => {
          if (!active) return;
          sound.play("complete");
          setScreen("mini-game");
          setProgress((previous) => {
            const next = { ...previous, completed: true };
            if (canSave) persistProgress(next);
            return next;
          });
        });
      });
    };

    void initialize().catch(() => {
      if (active) setGameLoadError(true);
    });

    return () => {
      active = false;
      orientation.removeEventListener("change", handleOrientationChange);
      sceneRef.current = null;
      game?.destroy(true);
      game = undefined;
    };
  }, [screen, gameAttempt]);

  useEffect(() => {
    const release = () => sceneRef.current?.clearTouchInput();
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", release);
    return () => {
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", release);
    };
  }, []);

  const hold = (direction: "left" | "right" | "down" | "jump", pressed: boolean) => {
    sceneRef.current?.setTouchInput(direction, pressed);
  };

  const continueStory = (choiceId?: string) => {
    const engine = storyRef.current;
    if (choiceId) {
      if (!engine.choose(choiceId)) return;
      setStrengthBadge(choiceId === "curious" ? "فضول الباحث" : "إصرار المجرّب");
    }
    else if (!engine.advance()) return;
    const next = engine.getCurrentNode();
    if (next.sceneId === "game") {
      setScreen("playing");
    }
    else {
      setStoryNode(next);
      setScreen("story");
    }
  };

  const finishAdventure = () => {
    sceneRef.current?.clearTouchInput();
    pendingSceneSnapshotRef.current = undefined;
    music.stop();
    setScreen("ending");
  };

  const restartAdventure = () => {
    setCheckpoint(null);
    setCheckpointError(false);
    void clearCheckpoint().catch(() => setCheckpointError(true));
    pendingSceneSnapshotRef.current = undefined;
    sceneRef.current = null;
    storyRef.current = new StoryEngine(ADHAM_MVP_STORY);
    setStoryNode(storyRef.current.getCurrentNode());
    setStrengthBadge(null);
    setWindRoute("watch");
    setBridgeApproach("wide-base");
    setShards(0);
    setReady(false);
    setGameLoadError(false);
    setScreen("intro");
  };

  const openChapter = (chapter: number) => {
    if (!Number.isInteger(chapter) || chapter < 0 || chapter > 3) return;
    if (chapter === 0) music.start();
    else music.stop();
    if (chapter < 3) {
      setPortalInitial(chapter as PortalIndex);
      setScreen("portals");
      return;
    }
    restartAdventure();
    setScreen("ending");
  };

  const openPortals = () => {
    music.stop();
    setPortalInitial(null);
    setScreen("portals");
  };

  const enterPortal = (index: PortalIndex, choice: number) => {
    if (![0, 1, 2, 3].includes(index) || ![0, 1].includes(choice)) return;
    setCheckpoint(null);
    setCheckpointError(false);
    void clearCheckpoint().catch(() => setCheckpointError(true));
    if (index === 0) music.start();
    else music.stop();
    pendingSceneSnapshotRef.current = undefined;
    setShards(0);
    setReady(false);
    setGameLoadError(false);
    const engine = new StoryEngine(ADHAM_MVP_STORY);
    if (index === 0) {
      engine.choose(choice === 0 ? "curious" : "brave");
      engine.advance();
      setStrengthBadge(choice === 0 ? "فضول الباحث" : "إصرار المجرّب");
    } else {
      setStrengthBadge(null);
    }
    storyRef.current = engine;
    setStoryNode(engine.getCurrentNode());
    setWindRoute(index === 1 && choice === 1 ? "gust" : "watch");
    setBridgeApproach(index === 2 && choice === 1 ? "side-brace" : "wide-base");
    setHighwayTheme(index === 3 && choice === 1 ? "city" : "highway");
    setScreen(
      index === 0
        ? "playing"
        : index === 1
          ? "wind-game"
          : index === 2
            ? "bridge-game"
            : "highway-game",
    );
  };

  useEffect(() => {
    if (screen !== "portals" && screen !== "playing" && screen !== "mini-game") music.stop();
  }, [screen]);

  return <main className={screen === "intro" ? "hub-shell" : "shell"} onClickCapture={(event) => {
    const target = event.target as Element;
    const button = target.closest("button");
    if (button && !button.disabled && !button.hasAttribute("data-sound-toggle")) sound.play("tap");
  }}>
    {!["intro", "portals", "garage", "studio", "birthday", "visual-vault", "logic-core", "gallery", "highway-game"].includes(screen) && <header className="topbar">
      <div><span className="eyebrow">A BIRTHDAY QUEST</span><h1>ADHAM <b>LAB 11</b></h1></div>
      <div className="header-actions">
        <button className="fullscreen-toggle" onClick={() => setScreen("intro")} aria-label="العودة للقائمة الرئيسية">⌂ القائمة</button>
        <button className="fullscreen-toggle" data-sound-toggle onClick={sound.toggle} aria-pressed={sound.enabled} aria-label={sound.enabled ? "إيقاف الصوت" : "تشغيل الصوت"}>{sound.enabled ? "♪ الصوت" : "♪ صامت"}</button>
        {(screen === "playing" || screen === "mini-game") && <button className="fullscreen-toggle" onClick={music.toggle} aria-pressed={music.enabled}>{music.enabled ? "♫ الموسيقى" : "♫ مكتومة"}</button>}
        {(screen === "playing" || screen === "mini-game") && <MusicVolume value={music.volume} onChange={music.changeVolume} />}
        <button className="fullscreen-toggle" onClick={() => void toggleFullscreen()} aria-label={isFullscreen ? "إنهاء ملء الشاشة" : "تشغيل ملء الشاشة"} aria-pressed={isFullscreen}>{isFullscreen ? "↙ خروج" : "⛶ ملء الشاشة"}</button>
      </div>
      {screen === "playing" && <div className="score"><span>ENERGY SHARDS</span><strong>{shards.toString().padStart(2, "0")} <i>◆</i></strong></div>}
    </header>}
    {screen !== "intro" && screen !== "portals" && screen !== "garage" && screen !== "studio" && screen !== "birthday" && screen !== "visual-vault" && screen !== "logic-core" && screen !== "gallery" && screen !== "highway-game" && <ChapterProgress screen={screen} />}
    {fullscreenMessage && <p className="fullscreen-message" role="status" dir="rtl">{fullscreenMessage}</p>}
    {screen === "intro" && <MainLabHub
      hasCheckpoint={Boolean(checkpoint)}
      soundEnabled={sound.enabled}
      fullscreen={isFullscreen}
      onSound={sound.toggle}
      onFullscreen={() => void toggleFullscreen()}
      onStart={() => openChapter(0)}
      onResume={resumeAdventure}
      onPortals={openPortals}
      onGarage={() => setScreen("garage")}
      onStudio={() => setScreen("studio")}
      onBirthday={() => setScreen("birthday")}
      onVisualVault={() => setScreen("visual-vault")}
      onLogicCore={() => setScreen("logic-core")}
      onGallery={() => setScreen("gallery")}
      onChapter={openChapter}
    />}
    {screen === "portals" && <LazyFeature><PortalScreen initial={portalInitial} onBack={() => { music.stop(); setScreen("intro"); }} onEnter={enterPortal}
      onMissionChange={index => { if (index === 0) music.start(); else music.stop(); }}
      musicEnabled={music.enabled} onMusicToggle={music.toggle} musicVolume={music.volume} onMusicVolumeChange={music.changeVolume} /></LazyFeature>}
    {screen === "garage" && <LazyFeature><CarGarage onBack={() => setScreen("intro")} /></LazyFeature>}
    {screen === "studio" && <LazyFeature><CreatorStudio onBack={() => setScreen("intro")} /></LazyFeature>}
    {screen === "birthday" && <LazyFeature><BirthdayStage onBack={() => setScreen("intro")} /></LazyFeature>}
    {screen === "visual-vault" && <LazyFeature><VisualVaultStage onBack={() => setScreen("intro")} onSoundEvent={sound.play} /></LazyFeature>}
    {screen === "logic-core" && <LazyFeature><LogicCoreStage onBack={() => setScreen("intro")} onSoundEvent={sound.play} /></LazyFeature>}
    {screen === "gallery" && <LazyFeature><InventionGalleryStage
      onBack={() => setScreen("intro")}
      onVisualVault={() => setScreen("visual-vault")}
      onLogicCore={() => setScreen("logic-core")}
      onGarage={() => setScreen("garage")}
      onStudio={() => setScreen("studio")}
      onBirthday={() => setScreen("birthday")}
      onPortals={openPortals}
    /></LazyFeature>}
    {checkpointError && <p className="fullscreen-message" role="status" dir="rtl">تعذر حفظ المرحلة على هذا الجهاز. تقدر تكمّل اللعب الآن.</p>}
    {screen === "story" && <section className="story-card" dir="rtl"><span className="eyebrow">ADHAM LAB 11 · حكايتك</span><SceneBackdrop scene={storyNode.id === "shared" ? "wadi" : "lab"} /><h2>{storyNode.title}</h2><p>{storyNode.dialogue}</p>{storyNode.id === "shared" && strengthBadge && <div className="strength-badge" role="status">✦ شارة قوتك: {strengthBadge}</div>}{storyNode.choices?.length ? <div className="story-choices">{storyNode.choices.map((choice) => <button className="story-action" key={choice.id} onClick={() => continueStory(choice.id)}>{choice.label}</button>)}</div> : <button className="story-action" onClick={() => continueStory()}>كمّل المغامرة</button>}</section>}
    <section className={`game-frame ${screen === "playing" ? "active" : "inactive"}`} aria-label="Playable game area" aria-hidden={screen !== "playing"}><div className="game-host" ref={hostRef} /><div className="loading" hidden={ready || gameLoadError}>INITIALIZING THE LAB…</div>{gameLoadError && screen === "playing" && <div className="loading game-error" role="alert" dir="rtl"><p>تعذر تحميل اللعبة. جرّب مرة أخرى.</p><button className="story-action" onClick={() => setGameAttempt((attempt) => attempt + 1)}>حاول مجددًا</button></div>}</section>
    {screen === "mini-game" && <LazyFeature><PatternMiniGame onComplete={() => setScreen("circuit-game")} /></LazyFeature>}
    {screen === "circuit-game" && <LazyFeature><CircuitPuzzleMiniGame onComplete={() => openChapter(1)} /></LazyFeature>}
    {screen === "wind-intro" && <section className="story-card" dir="rtl"><span className="eyebrow">المرحلة الثانية · ممر الرياح</span><SceneBackdrop scene="wind" /><h2>طريقان بين صخور الوادي</h2><p>خلف البوابة لقى أدهم ممر الرياح. راقب اتجاه شرائط الضوء، أو جرّب دفعة هواء صغيرة. في الطريقين هتوجّه الطائرة عبر أربع حلقات.</p><div className="story-choices"><button className="story-action" onClick={() => { setWindRoute("watch"); setScreen("wind-game"); }}>أراقب اتجاه الريح</button><button className="story-action" onClick={() => { setWindRoute("gust"); setScreen("wind-game"); }}>أجرّب دفعة هواء صغيرة</button></div></section>}
    {screen === "wind-game" && <LazyFeature><WindGliderMiniGame route={windRoute} onComplete={() => openChapter(2)} /></LazyFeature>}
    {screen === "bridge-intro" && <section className="story-card" dir="rtl"><span className="eyebrow">المرحلة الثالثة · ورشة الضوء</span><SceneBackdrop scene="workshop" /><h2>قطع البناء وصلت للمرصد</h2><p>وصل أدهم لورشة الضوء. قدامك خمس قطع وجسر ناقص. اختار شكل البداية وثبّت القطع عشان تعبر للمرصد.</p><div className="story-choices"><button className="story-action" onClick={() => { setBridgeApproach("wide-base"); setScreen("bridge-game"); }}>أبدأ بقاعدة عريضة</button><button className="story-action" onClick={() => { setBridgeApproach("side-brace"); setScreen("bridge-game"); }}>أبدأ بدعامة جانبية</button></div></section>}
    {screen === "bridge-game" && <LazyFeature><BridgeBuilderMiniGame approach={bridgeApproach} onComplete={() => setScreen("memory-game")} /></LazyFeature>}
    {screen === "memory-game" && <LazyFeature><SequenceMiniGame onComplete={() => setScreen("ending")} /></LazyFeature>}
    {screen === "ending" && <section className="story-card ending-card" dir="rtl"><img className="hero-portrait ending-portrait" src="/assets/adham-home-portrait.png" alt="أدهم بعد انتهاء المغامرة" /><span className="eyebrow">مهمتك خلصت… وحكايتك مستمرة</span><h2>إحنا فخورين بيك يا أدهم</h2>{strengthBadge && <div className="strength-badge ending-badge">رحلتك أظهرت {strengthBadge}</div>}<p>بنحبك في كل وقت، سواء كسبت أو خسرت، نجحت أو أخفقت. حبنا ليك دايمًا ومن غير أي شروط.</p><span>بابا وماما ❤️</span><button className="story-action restart-action" onClick={restartAdventure}>ابدأ مغامرة جديدة</button></section>}
    {screen === "playing" && <section className="hud"><div><span>PERSONAL BEST</span><strong>{progress.bestShards} / 10</strong></div><div><span>LEVEL STATUS</span><strong>{progress.completed ? "GATE OPENED" : "COLLECT 10 SHARDS"}</strong></div><div><span>SAVE STATUS</span><strong>{saveAvailable ? "LOCAL SAVE READY" : "SAVE PENDING"}</strong>{retryAvailable && <button className="retry-save" onClick={retrySave}>RETRY SAVE</button>}</div></section>}
    {screen === "playing" && <TouchControls onHold={hold} />}
    {screen === "playing" && <button className="finish-adventure" onClick={finishAdventure}>اذهب إلى رسالة بابا وماما</button>}
    {screen === "highway-game" && <LazyFeature><TurboHighwayMiniGame initialTheme={highwayTheme} onBack={() => setScreen("portals")} /></LazyFeature>}
    {!["intro", "portals", "garage", "studio", "birthday", "visual-vault", "logic-core", "gallery", "highway-game"].includes(screen) && <footer><span>ENGINEERED WITH LOVE BY DAD. ❤️</span><small>BEST RUN: {progress.bestShards}/10</small></footer>}
  </main>;
}

export default function App() {
  if (new URLSearchParams(window.location.search).get("preview") === "1") {
    return <Suspense fallback={<main className="shell"><p role="status" dir="rtl">جاري تجهيز شريط المعاينة…</p></main>}><VisualPreviewHub /></Suspense>;
  }
  return <GameApp />;
}
