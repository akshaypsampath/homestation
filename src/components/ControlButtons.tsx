import { Box, HStack } from "@chakra-ui/react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { buttonColors } from "../services/device-api";

/**
 * Buttons shared by the header's TV/volume/brightness controls and the lights
 * row, all on the same 2.6em footprint as NightModeToggle / RightNowTomorrowToggle.
 */

// Holding a HoldButton repeats, like holding the volume / Alt+[ ] keys.
const REPEAT_DELAY_MS = 450;
const REPEAT_INTERVAL_MS = 200;

type Status = "idle" | "busy" | "ok" | "error";

/**
 * Phone layout: buttons fill their grid cell (full width, fixed 46px height)
 * instead of being 2.6em squares, so a row of them spans the card evenly.
 */
const FluidContext = createContext(false);
export const FluidButtons = FluidContext.Provider;

function useSize() {
  const fluid = useContext(FluidContext);
  return fluid
    ? ({ w: "100%", h: "46px", minW: 0, flexShrink: 1, fontSize: "17px" } as const)
    : ({ w: "2.6em", h: "2.6em", flexShrink: 0, fontSize: "1.1em" } as const);
}

/**
 * A mirrored minus/plus pair: two HoldButtons (side="left"/"right") 2px apart.
 * In the phone grid it spans two columns, each half one column wide.
 */
export function ButtonPair({ children }: { children: ReactNode }) {
  const fluid = useContext(FluidContext);
  return fluid ? (
    <HStack spacing="2px" gridColumn="span 2" w="100%" minW={0}>
      {children}
    </HStack>
  ) : (
    <HStack spacing="2px" flexShrink={0}>
      {children}
    </HStack>
  );
}

/**
 * Square button that runs `action` and briefly flashes green/red with the
 * result. `selected` keeps it highlighted (e.g. the running light animation).
 */
export function ActionButton({
  label,
  action,
  isDarkMode,
  selected = false,
  children,
}: {
  label: string;
  action: () => Promise<unknown>;
  isDarkMode: boolean;
  selected?: boolean;
  children: ReactNode;
}) {
  const c = buttonColors(isDarkMode);
  const size = useSize();
  const [status, setStatus] = useState<Status>("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const press = () => {
    window.clearTimeout(timer.current);
    setStatus("busy");
    const settle = (next: Status) => {
      setStatus(next);
      timer.current = window.setTimeout(() => setStatus("idle"), 1500);
    };
    action().then(
      () => settle("ok"),
      (err) => {
        console.error(err);
        settle("error");
      },
    );
  };

  return (
    <Box
      as="button"
      type="button"
      onClick={press}
      {...size}
      borderRadius={size.w === "100%" ? "14px" : "0.6em"}
      bg={status === "busy" || selected ? c.pressed : c.bg}
      color={status === "error" ? "red.400" : status === "ok" ? "green.400" : c.fg}
      display="flex"
      alignItems="center"
      justifyContent="center"
      cursor="pointer"
      boxShadow={selected ? `0 0 0 2px var(--chakra-colors-blue-200), ${c.shadow}` : c.shadow}
      transition="background 0.15s ease, color 0.15s ease, filter 0.15s ease"
      _hover={{ filter: "brightness(1.05)" }}
      _active={{ bg: c.pressed }}
      aria-label={label}
      aria-pressed={selected}
      title={label}
      aria-busy={status === "busy"}
    >
      {children}
    </Box>
  );
}

/**
 * Button the same size as ActionButton that fires on press, then repeats while
 * held, like holding the volume / Alt+[ ] keys. `side` shapes it as one half of
 * a mirrored minus/plus pair: fully rounded on the outer end, nearly square on
 * the inner edge where it meets its partner.
 */
export function HoldButton({
  label,
  onStep,
  isDarkMode,
  side,
  children,
}: {
  label: string;
  onStep: () => void;
  isDarkMode: boolean;
  side?: "left" | "right";
  children: ReactNode;
}) {
  const size = useSize();
  const fluid = size.w === "100%";
  const outer = fluid ? "23px" : "1.3em";
  const inner = fluid ? "4px" : "0.2em";
  const radius =
    side === "left" ? `${outer} ${inner} ${inner} ${outer}` : side === "right" ? `${inner} ${outer} ${outer} ${inner}` : fluid ? "14px" : "0.6em";
  const c = buttonColors(isDarkMode);
  const timers = useRef<{ delay?: number; repeat?: number }>({});
  const [held, setHeld] = useState(false);

  const stop = () => {
    window.clearTimeout(timers.current.delay);
    window.clearInterval(timers.current.repeat);
    timers.current = {};
    setHeld(false);
  };
  useEffect(() => stop, []);

  return (
    <Box
      as="button"
      type="button"
      onPointerDown={(e: React.PointerEvent) => {
        e.preventDefault();
        stop();
        setHeld(true);
        onStep();
        timers.current.delay = window.setTimeout(() => {
          timers.current.repeat = window.setInterval(onStep, REPEAT_INTERVAL_MS);
        }, REPEAT_DELAY_MS);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyDown={(e: React.KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") onStep();
      }}
      {...size}
      flex={fluid ? 1 : undefined}
      borderRadius={radius}
      bg={held ? c.pressed : c.bg}
      color={c.fg}
      boxShadow={c.shadow}
      display="flex"
      alignItems="center"
      justifyContent="center"
      cursor="pointer"
      transition="background 0.1s ease, filter 0.15s ease"
      _hover={{ filter: "brightness(1.05)" }}
      aria-label={label}
      title={label}
      style={{ touchAction: "none" }}
    >
      {children}
    </Box>
  );
}
