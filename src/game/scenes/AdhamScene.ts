import Phaser from "phaser";
import { isGateUnlocked, REQUIRED_SHARDS } from "../rules";
import { getSceneLayout, scaleCoordinateBetweenViewports } from "../layout";
import { updateJumpAssist } from "../jumpAssist";
import { getBackflipSpinProgress } from "../../app/backflipPhysics";
import {
  CROUCH_MOVE_SPEED,
  CROUCH_SCALE_X,
  CROUCH_SCALE_Y,
  DROP_THROUGH_NUDGE_VELOCITY,
  DROP_THROUGH_WINDOW_MS,
  FAST_FALL_VELOCITY,
  hasHeadroomToStand,
  isStandingOnPlatform,
  STANDING_BODY_BOTTOM_OFFSET,
  STANDING_BODY_HEIGHT,
} from "../crouchAssist";

type TouchState = { left: boolean; right: boolean; down: boolean; jump: boolean };
export type AdhamSceneSnapshot = { shards: number; xRatio: number; yRatio: number; velocityX: number; velocityY: number; facingLeft: boolean };

export class AdhamScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private platform!: Phaser.Physics.Arcade.Image;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private spaceKey!: Phaser.Input.Keyboard.Key;
  private touch: TouchState = { left: false, right: false, down: false, jump: false };
  private shards = 0;
  private readonly initialSnapshot?: AdhamSceneSnapshot;
  private scoreText!: Phaser.GameObjects.Text;
  private gate!: Phaser.GameObjects.Rectangle;
  private completed = false;
  private movingMs = 0;
  private airborne = false;
  private coyoteMs = 0;
  private jumpBufferMs = 0;
  private baseScaleX = 1;
  private baseScaleY = 1;
  private crouching = false;
  private dropThroughMs = 0;
  private prevDownHeld = false;
  private swipeStart: { x: number; y: number; time: number; active: boolean; triggered: boolean; pointerId: number } = {
    x: 0,
    y: 0,
    time: 0,
    active: false,
    triggered: false,
    pointerId: -1,
  };
  private pendingFlip = false;
  private flipTween: Phaser.Tweens.Tween | null = null;
  private flipScaleTween: Phaser.Tweens.Tween | null = null;
  private flipBaseScale: { x: number; y: number } | null = null;
  private echoTimers: Phaser.Time.TimerEvent[] = [];
  private reduceMotion = false;
  private resizeHandler!: (size: Phaser.Structs.Size) => void;
  private loadErrorHandler!: (file: Phaser.Loader.File) => void;
  private pointerDownHandler?: (pointer: Phaser.Input.Pointer) => void;
  private pointerMoveHandler?: (pointer: Phaser.Input.Pointer) => void;
  private pointerUpHandler?: (pointer: Phaser.Input.Pointer) => void;

  constructor(snapshot?: AdhamSceneSnapshot) {
    super("AdhamScene");
    this.initialSnapshot = snapshot;
  }

  getSnapshot(): AdhamSceneSnapshot {
    const { width, height } = this.scale;
    return {
      shards: this.shards,
      xRatio: Phaser.Math.Clamp(this.player.x / width, 0, 1),
      yRatio: Phaser.Math.Clamp(this.player.y / height, 0, 1),
      velocityX: (this.player.body as Phaser.Physics.Arcade.Body).velocity.x,
      velocityY: (this.player.body as Phaser.Physics.Arcade.Body).velocity.y,
      facingLeft: this.player.flipX,
    };
  }

  preload() {
    this.loadErrorHandler = (file: Phaser.Loader.File) => {
      this.game.events.emit("adham-load-error", { key: file.key, type: file.type });
    };
    this.load.on("loaderror", this.loadErrorHandler);
    for (const name of ["idle", "walk", "run", "jump"]) {
      this.load.spritesheet(`adham-${name}`, `/assets/adham-${name}.png`, { frameWidth: 192, frameHeight: 320 });
    }
  }

  create() {
    this.load.off("loaderror", this.loadErrorHandler);
    const { width, height } = this.scale;
    let previousWidth = width;
    let previousHeight = height;
    const layout = getSceneLayout(width, height);
    const heroHeight = layout.portrait ? 150 : 100;
    const heroWidth = heroHeight * (192 / 320);
    for (const [name, frames, rate] of [["idle", 6, 5], ["walk", 8, 9], ["run", 8, 12]] as const) {
      const key = `adham-${name}`;
      if (!this.anims.exists(key)) this.anims.create({ key, frames: this.anims.generateFrameNumbers(key, { start: 0, end: frames - 1 }), frameRate: rate, repeat: -1 });
    }
    this.shards = Phaser.Math.Clamp(Math.floor(this.initialSnapshot?.shards ?? 0), 0, REQUIRED_SHARDS);
    const snapshot = this.initialSnapshot;
    const playerStart = snapshot
      ? {
          x: Phaser.Math.Clamp((Number.isFinite(snapshot.xRatio) ? snapshot.xRatio : .1) * width, heroWidth / 2 + 8, width - heroWidth / 2 - 8),
          y: Phaser.Math.Clamp((Number.isFinite(snapshot.yRatio) ? snapshot.yRatio : .5) * height, heroHeight / 2 + 24, layout.groundTopY - heroHeight / 2),
        }
      : layout.playerStart;
    const background = this.add.graphics();
    background.fillGradientStyle(0x263d60, 0x263d60, 0x0b1020, 0x0b1020, 1);
    background.fillRect(0, 0, width, height);

    const canyon = this.add.graphics();
    canyon.fillStyle(0xd9a66b, 0.12);
    canyon.fillCircle(width * 0.74, height * 0.34, layout.portrait ? 104 : 82);
    canyon.fillStyle(0x1a2a44, 0.96);
    canyon.beginPath();
    canyon.moveTo(0, height * 0.22);
    canyon.lineTo(width * 0.18, height * 0.31);
    canyon.lineTo(width * 0.33, height * 0.48);
    canyon.lineTo(width * 0.2, height * 0.62);
    canyon.lineTo(0, height * 0.69);
    canyon.closePath();
    canyon.fillPath();
    canyon.beginPath();
    canyon.moveTo(width, height * 0.18);
    canyon.lineTo(width * 0.83, height * 0.3);
    canyon.lineTo(width * 0.68, height * 0.47);
    canyon.lineTo(width * 0.81, height * 0.61);
    canyon.lineTo(width, height * 0.68);
    canyon.closePath();
    canyon.fillPath();
    canyon.lineStyle(2, 0xd9a66b, 0.25);
    canyon.lineBetween(0, height * 0.69, width * 0.2, height * 0.62);
    canyon.lineBetween(width, height * 0.68, width * 0.81, height * 0.61);

    // Painted rock faces and light traces stay behind the playable objects.
    const details = this.add.graphics();
    details.fillStyle(0x354963, 0.5);
    details.fillTriangle(0, height * 0.25, width * 0.18, height * 0.34, width * 0.07, height * 0.49);
    details.fillTriangle(width, height * 0.22, width * 0.83, height * 0.34, width * 0.95, height * 0.51);
    details.lineStyle(2, 0x8dd9e8, 0.24);
    for (let i = 0; i < 4; i++) {
      const y = height * (0.39 + i * 0.055);
      details.lineBetween(0, y, width * (0.1 + i * 0.025), y + height * 0.025);
      details.lineBetween(width, y, width * (0.9 - i * 0.025), y + height * 0.025);
    }
    details.lineStyle(1, 0xffc66b, 0.25);
    details.strokeEllipse(width * 0.74, height * 0.34, layout.portrait ? 230 : 180, layout.portrait ? 230 : 180);

    const deviceMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
    const starCount = deviceMemory <= 2 ? 10 : layout.portrait ? 16 : 24;
    for (let i = 0; i < starCount; i++) {
      this.add.circle(Phaser.Math.Between(0, width), Phaser.Math.Between(20, height - 100), Phaser.Math.FloatBetween(1, 2), 0xb0e5ff, 0.38);
    }

    if (!this.textures.exists("adham-solid")) {
      const pixel = this.make.graphics({ x: 0, y: 0 });
      pixel.fillStyle(0xffffff).fillRect(0, 0, 4, 4);
      pixel.generateTexture("adham-solid", 4, 4);
      pixel.destroy();
    }

    this.add.rectangle(width / 2, layout.groundCenterY, width, 72, 0x1a2a44).setStrokeStyle(2, 0x263d60);
    const groundLights = this.add.graphics();
    groundLights.lineStyle(2, 0x00d7e8, 0.35);
    groundLights.lineBetween(0, layout.groundTopY + 9, width, layout.groundTopY + 9);
    for (let x = 16; x < width; x += 38) {
      groundLights.lineStyle(2, 0x7895aa, 0.35);
      groundLights.lineBetween(x, layout.groundTopY + 19, x + 10, layout.groundTopY + 28);
    }
    this.physics.world.setBounds(0, 0, width, height);
    const ground = this.physics.add.staticImage(width / 2, layout.groundCenterY, "adham-solid").setVisible(false);
    ground.setDisplaySize(width, 70).refreshBody();

    this.player = this.physics.add.sprite(layout.playerStart.x, layout.playerStart.y, "adham-idle");
    this.player.setPosition(playerStart.x, playerStart.y).setDisplaySize(heroWidth, heroHeight).setCollideWorldBounds(true).setBounce(0.02);
    this.baseScaleX = this.player.scaleX;
    this.baseScaleY = this.player.scaleY;
    this.crouching = false;
    this.dropThroughMs = 0;
    this.prevDownHeld = false;
    if (snapshot) {
      const body = this.player.body as Phaser.Physics.Arcade.Body;
      body.setVelocityX(Phaser.Math.Clamp(Number.isFinite(snapshot.velocityX) ? snapshot.velocityX : 0, -230, 230));
      body.setVelocityY(Phaser.Math.Clamp(Number.isFinite(snapshot.velocityY) ? snapshot.velocityY : 0, -510, 510));
      this.player.setFlipX(snapshot.facingLeft === true);
    }
    // Arcade Body.setSize expects source-texture units, not display pixels.
    this.player.body?.setSize(100, STANDING_BODY_HEIGHT, true);
    this.player.anims.play("adham-idle");
    this.movingMs = this.initialSnapshot && Math.abs(this.initialSnapshot.velocityX) > 0 ? 180 : 0;
    this.airborne = false;
    this.physics.add.collider(this.player, ground);

    const platform = this.physics.add.staticImage(layout.platform.x, layout.platform.y, "adham-solid").setVisible(false);
    platform.setDisplaySize(layout.platform.width, 18).refreshBody();
    this.platform = platform;
    this.add.rectangle(layout.platform.x, layout.platform.y, layout.platform.width, 18, 0x263d60).setStrokeStyle(2, 0x00d7e8);
    this.physics.add.collider(this.player, platform, undefined, () => this.dropThroughMs <= 0);

    this.resizeHandler = (size) => {
      if (!this.player?.body) return;
      const next = getSceneLayout(size.width, size.height);
      const body = this.player.body as Phaser.Physics.Arcade.Body;
      body.setBoundsRectangle(new Phaser.Geom.Rectangle(0, 0, size.width, size.height));
      const heroHeight = next.portrait ? 150 : 100;
      const heroWidth = heroHeight * (192 / 320);
      this.crouching = false;
      this.player.setDisplaySize(heroWidth, heroHeight);
      this.baseScaleX = this.player.scaleX;
      this.baseScaleY = this.player.scaleY;
      this.physics.world.setBounds(0, 0, size.width, size.height);
      ground.setPosition(size.width / 2, next.groundCenterY).setDisplaySize(size.width, 70).refreshBody();
      platform.setPosition(next.platform.x, next.platform.y).setDisplaySize(next.platform.width, 18).refreshBody();
      this.player.x = Phaser.Math.Clamp(scaleCoordinateBetweenViewports(this.player.x, previousWidth, size.width), heroWidth / 2 + 8, size.width - heroWidth / 2 - 8);
      this.player.y = Phaser.Math.Clamp(scaleCoordinateBetweenViewports(this.player.y, previousHeight, size.height), heroHeight / 2 + 24, next.groundTopY - heroHeight / 2);
      this.gate.setPosition(next.gate.x, next.gate.y);
      previousWidth = size.width;
      previousHeight = size.height;
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, this.resizeHandler);

    const isLightUpwardFlick = (dx: number, dy: number, elapsedMs: number) =>
      (dy <= -14 && Math.abs(dy) >= Math.abs(dx) * 0.7) ||
      (dy <= -8 && elapsedMs <= 220 && Math.abs(dy) >= Math.abs(dx) * 0.6);

    const tryTriggerUpwardFlip = (pointer: Phaser.Input.Pointer) => {
      if (!this.swipeStart.active || this.swipeStart.triggered || this.swipeStart.pointerId !== pointer.id) return;
      const dx = pointer.x - this.swipeStart.x;
      const dy = pointer.y - this.swipeStart.y;
      const elapsedMs = performance.now() - this.swipeStart.time;
      if (isLightUpwardFlick(dx, dy, elapsedMs)) {
        this.swipeStart.triggered = true;
        this.pendingFlip = true;
        this.touch.jump = true;
      }
    };

    const pointerCancelHandler = (pointer: Phaser.Input.Pointer) => {
      if (this.swipeStart.pointerId === pointer.id) {
        this.swipeStart.active = false;
        this.swipeStart.triggered = false;
        this.swipeStart.pointerId = -1;
      }
    };

    const triggerTapFlip = () => {
      const body = this.player?.body as Phaser.Physics.Arcade.Body | undefined;
      const onGround = Boolean(body && (body.blocked.down || body.touching.down));
      if (!onGround && this.player?.active) {
        this.pendingFlip = false;
        this.startFlip();
        return;
      }
      this.pendingFlip = true;
      this.touch.jump = true;
    };

    this.pointerDownHandler = (pointer: Phaser.Input.Pointer) => {
      if (this.completed) return;
      this.swipeStart = {
        x: pointer.x,
        y: pointer.y,
        time: performance.now(),
        active: true,
        triggered: false,
        pointerId: pointer.id,
      };
    };
    this.pointerMoveHandler = (pointer: Phaser.Input.Pointer) => {
      tryTriggerUpwardFlip(pointer);
    };
    const isTapNearPlayer = (pointer: Phaser.Input.Pointer, dx: number, dy: number, elapsedMs: number) => {
      if (!this.player || Math.hypot(dx, dy) >= 26 || elapsedMs > 550) return false;
      const padX = Math.max(72, this.player.displayWidth * 1.15);
      const padY = Math.max(72, this.player.displayHeight * 0.9);
      return (
        Math.abs(pointer.x - this.player.x) <= padX &&
        Math.abs(pointer.y - this.player.y) <= padY
      );
    };

    this.pointerUpHandler = (pointer: Phaser.Input.Pointer) => {
      if (this.swipeStart.pointerId === pointer.id) {
        tryTriggerUpwardFlip(pointer);
        if (!this.swipeStart.triggered) {
          const dx = pointer.x - this.swipeStart.x;
          const dy = pointer.y - this.swipeStart.y;
          const elapsedMs = performance.now() - this.swipeStart.time;
          if (isTapNearPlayer(pointer, dx, dy, elapsedMs)) {
            this.swipeStart.triggered = true;
            triggerTapFlip();
          }
        }
        this.swipeStart.active = false;
        this.swipeStart.triggered = false;
        this.swipeStart.pointerId = -1;
      }
    };
    this.input.on("pointerdown", this.pointerDownHandler);
    this.input.on("pointermove", this.pointerMoveHandler);
    this.input.on("pointerup", this.pointerUpHandler);
    this.input.on("pointerupoutside", this.pointerUpHandler);
    this.input.on("pointercancel", pointerCancelHandler);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.resizeHandler);
      if (this.pointerDownHandler) this.input.off("pointerdown", this.pointerDownHandler);
      if (this.pointerMoveHandler) this.input.off("pointermove", this.pointerMoveHandler);
      if (this.pointerUpHandler) {
        this.input.off("pointerup", this.pointerUpHandler);
        this.input.off("pointerupoutside", this.pointerUpHandler);
      }
      this.input.off("pointercancel", pointerCancelHandler);
      this.resetFlip();
      this.clearTouchInput();
    });

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.reduceMotion = reduceMotion;
    for (let i = 0; i < REQUIRED_SHARDS; i++) {
      if (i < this.shards) continue;
      const { x, y } = layout.shards[i];
      const shard = this.add.circle(x, y, 11, 0xffc66b).setStrokeStyle(3, 0xffe7ad);
      this.physics.add.existing(shard, true);
      this.physics.add.overlap(this.player, shard, () => {
        shard.destroy();
        this.shards += 1;
        this.scoreText.setText(`SHARDS  ${this.shards}/${REQUIRED_SHARDS}`);
        this.events.emit("score", this.shards);
        if (isGateUnlocked(this.shards)) this.gate.setFillStyle(0x64dca9);
      });
      if (!reduceMotion) {
        this.tweens.add({ targets: shard, y: y - 8, duration: 850 + i * 35, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      }
    }

    this.add.text(28, 24, "WADI GATE · FIRST DISCOVERY", { fontFamily: "Arial", fontSize: "17px", color: "#b0e5ff", letterSpacing: 3 });
    this.scoreText = this.add.text(28, 54, `SHARDS  ${this.shards}/${REQUIRED_SHARDS}`, { fontFamily: "Arial", fontSize: "24px", color: "#ffffff", fontStyle: "bold" });
    this.gate = this.add.rectangle(layout.gate.x, layout.gate.y, 46, 110, this.shards >= REQUIRED_SHARDS ? 0x64dca9 : 0x1a2a44).setStrokeStyle(4, 0xba29e2);
    this.add.text(layout.gate.x, layout.gate.y - 80, "EXIT", { fontFamily: "Arial", fontSize: "14px", color: "#d5ddff" }).setOrigin(0.5);
    this.physics.add.existing(this.gate, true);
    this.physics.add.overlap(this.player, this.gate, () => {
      if (isGateUnlocked(this.shards) && !this.completed) {
        this.completed = true;
        this.clearTouchInput();
        this.setCrouching(false);
        this.player.setVelocity(0, 0);
        this.player.anims.stop();
        const messageWidth = Math.min(width * 0.88, 600);
        const messageHeight = layout.portrait ? 190 : 150;
        this.add.rectangle(width / 2, height / 2, messageWidth, messageHeight, 0x10182f, 0.96).setStrokeStyle(3, 0x35e6ae);
        this.add.text(width / 2, height / 2 - 18, "GATE UNLOCKED", { fontFamily: "Arial", fontSize: layout.portrait ? "30px" : "34px", color: "#35e6ae", fontStyle: "bold" }).setOrigin(0.5);
        this.add.text(width / 2, height / 2 + 28, "LEVEL 01 COMPLETE  •  NICE WORK, ADHAM", { fontFamily: "Arial", fontSize: layout.portrait ? "14px" : "16px", color: "#ffffff" }).setOrigin(0.5);
        this.events.emit("complete");
      }
    });
    this.cursors = this.input.keyboard!.createCursorKeys();
    this.input.keyboard?.addCapture([
      Phaser.Input.Keyboard.KeyCodes.LEFT,
      Phaser.Input.Keyboard.KeyCodes.RIGHT,
      Phaser.Input.Keyboard.KeyCodes.UP,
      Phaser.Input.Keyboard.KeyCodes.DOWN,
      Phaser.Input.Keyboard.KeyCodes.SPACE,
    ]);
    this.spaceKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.add.text(width / 2, height - 20, "MOVE  ◀ ▼ ▶     JUMP  ▲     COLLECT ALL 10", { fontFamily: "Arial", fontSize: layout.portrait ? "16px" : "13px", color: "#7f8db8" }).setOrigin(0.5);
    this.game.events.emit("adham-scene-ready", this);
  }

  setTouchInput(direction: keyof TouchState, pressed: boolean) {
    if (direction === "jump") {
      if (pressed && !this.touch.jump) this.touch.jump = true;
      return;
    }
    this.touch[direction] = pressed;
  }

  private startFlip() {
    if (!this.player) return;
    this.resetFlip();
    // Match athletic backflip: facing left (flipX) flips clockwise (+360); facing right flips counter-clockwise (-360).
    const targetAngle = this.player.flipX ? 360 : -360;
    const baseScaleX = this.player.scaleX;
    const baseScaleY = this.player.scaleY;
    this.flipBaseScale = { x: baseScaleX, y: baseScaleY };

    this.flipTween = this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 640,
      onUpdate: (tween) => {
        if (!this.player) return;
        const u = tween.getValue() ?? 0;
        const { spinFraction } = getBackflipSpinProgress(u);
        this.player.setAngle(targetAngle * spinFraction);
      },
      onComplete: () => {
        this.flipTween = null;
        this.player?.setAngle(0);
        if (this.flipBaseScale) {
          this.player?.setScale(this.flipBaseScale.x, this.flipBaseScale.y);
          this.flipBaseScale = null;
        }
      },
    });

    // Tight gymnastic tuck at apex (low moment of inertia -> fast spin), extending before landing.
    this.flipScaleTween = this.tweens.add({
      targets: this.player,
      scaleX: baseScaleX * 0.86,
      scaleY: baseScaleY * 0.78,
      duration: 210,
      yoyo: true,
      delay: 110,
      ease: "Sine.easeInOut",
      onComplete: () => {
        this.flipScaleTween = null;
      },
    });

    if (this.reduceMotion) return;

    // Spawn 3 translucent afterimage echoes tracing the backflip arc.
    for (let i = 1; i <= 3; i++) {
      const timer = this.time.delayedCall(i * 75, () => {
        if (!this.player?.active || !this.airborne) return;
        const echo = this.add
          .image(this.player.x, this.player.y, this.player.texture.key, this.player.frame.name)
          .setDisplaySize(this.player.displayWidth, this.player.displayHeight)
          .setFlipX(this.player.flipX)
          .setAngle(this.player.angle)
          .setTint(0x7ef9ff)
          .setAlpha(0.36 - i * 0.08)
          .setDepth(this.player.depth - 1);
        this.tweens.add({
          targets: echo,
          alpha: 0,
          duration: 260,
          ease: "Quad.easeOut",
          onComplete: () => echo.destroy(),
        });
      });
      this.echoTimers.push(timer);
    }
  }

  private resetFlip() {
    if (this.flipTween) {
      this.flipTween.stop();
      this.flipTween = null;
    }
    if (this.flipScaleTween) {
      this.flipScaleTween.stop();
      this.flipScaleTween = null;
    }
    for (const timer of this.echoTimers) {
      timer.remove(false);
    }
    this.echoTimers = [];
    this.player?.setAngle(0);
    if (this.flipBaseScale) {
      this.player?.setScale(this.flipBaseScale.x, this.flipBaseScale.y);
      this.flipBaseScale = null;
    }
  }

  private setCrouching(next: boolean) {
    if (!this.player || this.crouching === next) return;
    const oldScaleY = this.player.scaleY;
    const nextScaleX = next ? this.baseScaleX * CROUCH_SCALE_X : this.baseScaleX;
    const nextScaleY = next ? this.baseScaleY * CROUCH_SCALE_Y : this.baseScaleY;
    this.crouching = next;
    if (this.flipBaseScale) {
      this.flipBaseScale = { x: nextScaleX, y: nextScaleY };
    }
    this.player.setScale(nextScaleX, nextScaleY);
    this.player.y += STANDING_BODY_BOTTOM_OFFSET * (oldScaleY - nextScaleY);
  }

  private getPlayerAndPlatformBounds(body: Phaser.Physics.Arcade.Body) {
    const plat = this.platform.body as Phaser.Physics.Arcade.StaticBody;
    return {
      player: { left: body.left, right: body.right, top: body.top, bottom: body.bottom },
      platform: { left: plat.left, right: plat.right, top: plat.top, bottom: plat.bottom },
    };
  }

  clearTouchInput() {
    this.touch = { left: false, right: false, down: false, jump: false };
    this.pendingFlip = false;
    this.prevDownHeld = false;
  }

  update(_time: number, delta: number) {
    if (!this.player?.body || this.completed) return;
    const left = Boolean(this.cursors.left?.isDown || this.touch.left);
    const right = Boolean(this.cursors.right?.isDown || this.touch.right);
    const down = Boolean(this.cursors.down?.isDown || this.touch.down);
    const downJustPressed = down && !this.prevDownHeld;
    this.prevDownHeld = down;
    if (this.dropThroughMs > 0) this.dropThroughMs = Math.max(0, this.dropThroughMs - delta);

    const jumpPressed = Phaser.Input.Keyboard.JustDown(this.cursors.up!) || Phaser.Input.Keyboard.JustDown(this.spaceKey) || this.touch.jump;
    this.touch.jump = false;
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const onGround = body.blocked.down || body.touching.down;
    const { player: playerBounds, platform: platformBounds } = this.getPlayerAndPlatformBounds(body);

    if (downJustPressed && isStandingOnPlatform(playerBounds, platformBounds, onGround, this.dropThroughMs)) {
      this.dropThroughMs = DROP_THROUGH_WINDOW_MS;
      this.setCrouching(false);
      body.setVelocityY(Math.max(body.velocity.y, DROP_THROUGH_NUDGE_VELOCITY));
    }

    const standingHeightPx = STANDING_BODY_HEIGHT * this.baseScaleY;
    const canStand = hasHeadroomToStand(playerBounds, platformBounds, standingHeightPx, this.crouching);
    const wantsCrouch = onGround && this.dropThroughMs <= 0 && (down || !canStand);
    if (wantsCrouch) {
      this.setCrouching(true);
    } else if (!onGround || canStand) {
      this.setCrouching(false);
    }

    const jumpAssist = updateJumpAssist(
      { coyoteMs: this.coyoteMs, bufferMs: this.jumpBufferMs },
      onGround,
      jumpPressed,
      delta,
    );
    this.coyoteMs = jumpAssist.state.coyoteMs;
    this.jumpBufferMs = jumpAssist.state.bufferMs;
    const moveSpeed = this.crouching ? CROUCH_MOVE_SPEED : 230;
    if (left) body.setVelocityX(-moveSpeed);
    else if (right) body.setVelocityX(moveSpeed);
    else body.setVelocityX(0);

    if (jumpAssist.shouldJump && canStand) {
      this.setCrouching(false);
      body.setVelocityY(-510);
      if (this.pendingFlip) {
        this.pendingFlip = false;
        this.startFlip();
      }
    } else if (!onGround && down && this.dropThroughMs <= 0) {
      body.setVelocityY(Math.max(body.velocity.y, FAST_FALL_VELOCITY));
    }

    const moving = left !== right;
    this.movingMs = moving ? this.movingMs + delta : 0;
    if (left || right) this.player.setFlipX(Boolean(left && !right));
    const inAir = !body.blocked.down && !body.touching.down;
    if (inAir) {
      if (!this.airborne) this.player.anims.stop();
      this.airborne = true;
      const jumpFrame = body.velocity.y < -300 ? 1 : body.velocity.y < -80 ? 2 : body.velocity.y < 130 ? 3 : body.velocity.y < 350 ? 4 : 5;
      if (this.player.texture.key !== "adham-jump" || this.player.frame.name !== String(jumpFrame)) this.player.setTexture("adham-jump", jumpFrame);
    } else {
      if (this.airborne && body.velocity.y >= 0) {
        this.resetFlip();
        this.pendingFlip = false;
      }
      this.airborne = false;
      const animation = !moving ? "adham-idle" : this.movingMs < 180 ? "adham-walk" : "adham-run";
      if (this.player.anims.currentAnim?.key !== animation || !this.player.anims.isPlaying) this.player.anims.play(animation);
    }
  }
}
