import { useEffect, useRef, useState, type CSSProperties } from 'react';
import FRAMING from 'virtual:avatar/framing';
import { CHARACTERS, characterById } from '../../../avatar/characters';
import { leaseAvatar, warmAvatars } from '../../../avatar/pool';
import { OrbitLoader } from '../../atoms/OrbitLoader/OrbitLoader';
import { Sweep } from '../../atoms/Sweep/Sweep';
import type { AvatarHandle, AvatarView, CharacterId, Mood, Motion } from '../../../avatar/types';
import './Stage.css';

export interface StageProps {
  who: CharacterId;
  mood: Mood;
  motion: Motion;
  speed?: number;
  bounce?: number;
  turn: number;
  paused?: boolean;
  /** False holds off asking for the character, e.g. while the studio waits behind the onboarding card. */
  live?: boolean;
  /** Clear colour of the 3D canvas. */
  background?: string;
  /** A colour glint sweeps across the stage when the character changes. False when the page sweeps a wider area itself. */
  sweep?: boolean;
  /** Head room around the character (1 = tight). */
  pad?: number;
  /** How the character answers the pointer: lean toward it (the default), turn to face it, or ignore it. Read when a character comes on. */
  pointer?: AvatarView['pointer'];
  /** Once the character on stage is up, sculpt the others in the background, so picking one is instant. */
  warm?: boolean;
  onTurn?: (degrees: number) => void;
  /** The character changed emotion by itself (a tap on it returns it to neutral). */
  onMood?: (mood: Mood) => void;
}

interface Applied { mood: Mood; motion: Motion; speed: number; bounce: number; turn: number }
type PerCharacter<T> = Partial<Record<CharacterId, T>>;

const BACKGROUND = '#f6f6f6';
/** A little longer than the slot's fade in Stage.css: a character leaves the stage before it is given back. */
const LEAVE_MS = 240;

/**
 * The live character. Characters are sculpted once for the whole app (see avatar/pool.ts); the stage leases the one
 * it shows and gives it back when another comes on, so a character already seen anywhere is here at once. Only the
 * character on stage renders, and only while the stage is on screen and the tab is visible. Until it arrives, the
 * orbit loader holds its place; if WebGL is missing or the sculpt fails, a still poster stands in. If another stage
 * takes the character while this one shows it, its last frame stays here until it is back.
 * With `warm`, the other characters are sculpted in the background while the page is quiet.
 */
export function Stage(props: StageProps) {
  const { who, pad = 1.12, live = true, warm = false, background = BACKGROUND, sweep: sweepOn = true } = props;
  const latest = useRef(props);
  latest.current = props;

  const rootRef = useRef<HTMLDivElement>(null);
  const slots = useRef<PerCharacter<HTMLDivElement | null>>({});
  const handles = useRef<PerCharacter<AvatarHandle>>({});
  const applied = useRef<PerCharacter<Applied>>({});
  /** Characters on their way out: each gives its character back now. */
  const leaving = useRef<PerCharacter<() => void>>({});
  const visible = useRef(true);
  const gone = useRef(false);

  /** Characters in their slot: live, or as a still while another stage has them. */
  const [here, setHere] = useState<PerCharacter<boolean>>({});
  const [failed, setFailed] = useState<PerCharacter<boolean>>({});

  /** Only the character on stage keeps rendering; one on its way out holds its last frame. */
  const run = () => {
    const awake = latest.current.live !== false && !document.hidden && visible.current;
    for (const [id, h] of Object.entries(handles.current) as [CharacterId, AvatarHandle][]) {
      if (awake && id === latest.current.who) h.resume();
      else h.pause();
    }
  };

  /** Push only what changed into the running character. */
  const apply = (id: CharacterId) => {
    const h = handles.current[id];
    if (!h) return;
    const p = latest.current;
    const was = applied.current[id];
    const now: Applied = { mood: p.mood, motion: p.motion, speed: p.paused ? 0 : p.speed ?? 1, bounce: p.bounce ?? 1, turn: Math.round(p.turn) };
    if (now.mood !== was?.mood) h.setEmotion(now.mood);
    if (now.motion !== was?.motion) h.setMotion(now.motion);
    if (now.speed !== was?.speed) h.setSpeed(now.speed);
    if (now.bounce !== was?.bounce) h.setBounce(now.bounce);
    if (now.turn !== was?.turn) h.setTurn(now.turn);
    applied.current[id] = now;
  };

  // Lifetime: pause off screen and in background tabs.
  useEffect(() => {
    gone.current = false;
    const onVisibility = () => run();
    document.addEventListener('visibilitychange', onVisibility);
    const io = new IntersectionObserver((entries) => {
      visible.current = entries[entries.length - 1].isIntersecting;
      run();
    });
    if (rootRef.current) io.observe(rootRef.current);
    return () => {
      gone.current = true;
      document.removeEventListener('visibilitychange', onVisibility);
      io.disconnect();
      Object.values(leaving.current).forEach((leave) => leave());
    };
    // run reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The character on stage: lease it for as long as it is the one shown.
  useEffect(() => {
    const slot = slots.current[who];
    if (!live || !slot) return;
    // Picked again while still on its way out.
    leaving.current[who]?.();

    let still: HTMLCanvasElement | null = null;
    const release = leaseAvatar(who, {
      box: slot,
      view: {
        background,
        pad,
        pointer: latest.current.pointer,
        onTurn: (deg) => { if (latest.current.who === who) latest.current.onTurn?.(deg); },
        onEmotion: (mood) => {
          if (latest.current.who !== who) return;
          applied.current[who] = { ...applied.current[who]!, mood };
          latest.current.onMood?.(mood);
        },
      },
      onHold: (handle) => {
        still?.remove();
        still = null;
        handles.current[who] = handle;
        // It comes as its last stage left it: push everything.
        delete applied.current[who];
        apply(who);
        run();
        setHere((h) => ({ ...h, [who]: true }));
      },
      onLost: (frame) => {
        delete handles.current[who];
        still = frame;
        slot.append(frame);
      },
      onFail: () => setFailed((f) => ({ ...f, [who]: true })),
    });

    return () => {
      const leave = () => {
        clearTimeout(timer);
        delete leaving.current[who];
        delete handles.current[who];
        release();
        still?.remove();
        if (!gone.current) setHere((h) => ({ ...h, [who]: false }));
      };
      // The slot fades out first. A stage that is going away or put away gives the character back at once.
      const timer = window.setTimeout(leave, LEAVE_MS);
      leaving.current[who] = leave;
      if (gone.current || latest.current.live === false) leave(); else run();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [who, live]);

  const onStage = !!here[who];
  useEffect(() => {
    if (warm && live && onStage) return warmAvatars(who);
  }, [warm, live, onStage, who]);

  // Every render: forward the controls to the character on stage.
  useEffect(() => apply(who));

  const character = characterById(who);
  const waiting = live && !here[who] && !failed[who];

  return (
    <div ref={rootRef} className="sd-stage" role="img" aria-label={`${character.title}, live 3D character. Drag to turn, tap to hop.`}>
      {sweepOn && <Sweep trigger={who} />}

      {/* Only when the 3D cannot start. Sized by the same rule as the camera (see Stage.css). */}
      {failed[who] && (
        <div
          className="sd-poster"
          aria-hidden="true"
          style={{ '--pad': pad, '--fit': FRAMING[who].tall / FRAMING[who].wide } as CSSProperties}
        >
          <img key={who} src={character.poster} alt="" width={800} height={800} decoding="async" />
        </div>
      )}

      {CHARACTERS.map(({ id }) => (
        <div
          key={id}
          ref={(el) => { slots.current[id] = el; }}
          className={'sd-slot' + (id === who && here[id] ? ' is-live' : '')}
        />
      ))}

      <OrbitLoader on={waiting} />
    </div>
  );
}
