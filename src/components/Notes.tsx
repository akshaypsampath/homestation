import { Box, HStack, Text, Textarea, VStack } from "@chakra-ui/react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { FaCheck, FaRegStickyNote } from "react-icons/fa";

/**
 * Notes panel: a to-do list of bullets and one level of sub-bullets.
 * - Type on a line; Enter starts a new one, Tab / Shift+Tab indent and
 *   outdent, Backspace on an empty line deletes it, arrows move between lines.
 * - Click a bullet to check it off: it grays out and drops to the bottom (a
 *   checked bullet takes its sub-bullets with it; a checked sub-bullet drops to
 *   the bottom of its group). Click again to uncheck.
 * Saved through hub-api to C:\ProgramData\homestation\notes.json (outside the
 * repo, which is public) -- server/notes.js.
 */

type Item = { id: string; text: string; done: boolean; indent: 0 | 1 };

// Height of a note's first line (font 2.1vh x line height 1.35, plus 0.15em padding top and bottom),
// so each bullet lines up with the first line of wrapped text.
const FIRST_LINE = "calc(2.1vh * 1.65)";

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** Unchecked groups first, then checked; inside a group, unchecked sub-bullets first. Order is otherwise kept. */
function normalize(items: Item[]): Item[] {
  const groups: Item[][] = [];
  items.forEach((it, i) => {
    if (it.indent === 0 || i === 0 || !groups.length) groups.push([{ ...it, indent: 0 }]);
    else groups[groups.length - 1].push(it);
  });
  const sorted = groups.map(([parent, ...kids]) => [parent, ...kids.filter((k) => !k.done), ...kids.filter((k) => k.done)]);
  return ([] as Item[]).concat(...sorted.filter((g) => !g[0].done), ...sorted.filter((g) => g[0].done));
}

function save(items: Item[], keepalive = false) {
  return fetch("/device/notes", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
    keepalive,
  });
}

export default function Notes({ isDarkMode }: { isDarkMode: boolean }) {
  const [items, setItems] = useState<Item[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftIndent, setDraftIndent] = useState<0 | 1>(0);
  const inputs = useRef(new Map<string, HTMLTextAreaElement>());
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const focusNext = useRef<{ id: string | "draft"; atEnd?: boolean } | null>(null);
  const latest = useRef(items);
  latest.current = items;
  const dirty = useRef(false);

  const muted = isDarkMode ? "whiteAlpha.600" : "blackAlpha.600";
  const divider = isDarkMode ? "whiteAlpha.200" : "blackAlpha.200";
  const accent = isDarkMode ? "blue.200" : "blue.500";

  useEffect(() => {
    fetch("/device/notes")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.items)) setItems(data.items);
      })
      .catch(() => {})
      .then(() => setLoaded(true));
  }, []);

  // Save shortly after each change (and right away if the page is closing).
  useEffect(() => {
    if (!loaded || !dirty.current) return;
    const t = window.setTimeout(() => {
      dirty.current = false;
      save(items).catch((err) => console.error("Saving notes failed:", err));
    }, 400);
    return () => window.clearTimeout(t);
  }, [items, loaded]);
  useEffect(() => {
    const flush = () => {
      if (dirty.current) save(latest.current, true).catch(() => {});
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);

  // Lines are text boxes that grow to fit their wrapped text.
  const panelRef = useRef<HTMLDivElement>(null);
  const fit = () =>
    panelRef.current?.querySelectorAll("textarea").forEach((el) => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    });
  useLayoutEffect(fit);
  useEffect(() => {
    const ro = new ResizeObserver(() => fit());
    if (panelRef.current) ro.observe(panelRef.current);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const f = focusNext.current;
    if (!f) return;
    focusNext.current = null;
    const el = f.id === "draft" ? draftRef.current : inputs.current.get(f.id);
    if (!el) return;
    el.focus();
    if (f.atEnd) el.setSelectionRange(el.value.length, el.value.length);
  });

  const change = (next: Item[]) => {
    dirty.current = true;
    setItems(next);
  };
  const update = (id: string, patch: Partial<Item>) => change(items.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  const toggle = (id: string) => change(normalize(items.map((it) => (it.id === id ? { ...it, done: !it.done } : it))));

  const onItemKey = (e: KeyboardEvent<HTMLTextAreaElement>, index: number) => {
    const it = items[index];
    if (e.key === "Enter") {
      e.preventDefault();
      const fresh: Item = { id: newId(), text: "", done: false, indent: it.indent };
      const next = [...items];
      next.splice(index + 1, 0, fresh);
      focusNext.current = { id: fresh.id };
      change(next);
    } else if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) update(it.id, { indent: 0 });
      else if (index > 0) update(it.id, { indent: 1 });
    } else if (e.key === "Backspace" && it.text === "") {
      e.preventDefault();
      const prev = items[index - 1];
      focusNext.current = prev ? { id: prev.id, atEnd: true } : { id: "draft" };
      change(normalize(items.filter((x) => x.id !== it.id)));
    } else if (e.key === "ArrowUp" && index > 0 && e.currentTarget.selectionEnd === 0) {
      e.preventDefault();
      focusNext.current = { id: items[index - 1].id, atEnd: true };
      setItems([...items]);
    } else if (e.key === "ArrowDown" && e.currentTarget.selectionStart === it.text.length) {
      e.preventDefault();
      focusNext.current = index + 1 < items.length ? { id: items[index + 1].id, atEnd: true } : { id: "draft" };
      setItems([...items]);
    }
  };

  const onDraftKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && draft.trim()) {
      e.preventDefault();
      const fresh: Item = { id: newId(), text: draft.trim(), done: false, indent: items.length ? draftIndent : 0 };
      // New lines go after the last unchecked group, above anything checked off.
      change(normalize([...items, fresh]));
      setDraft("");
    } else if (e.key === "Tab") {
      e.preventDefault();
      setDraftIndent(e.shiftKey || !items.length ? 0 : 1);
    } else if (e.key === "Backspace" && draft === "" && draftIndent === 1) {
      e.preventDefault();
      setDraftIndent(0);
    } else if (e.key === "ArrowUp" && items.length && e.currentTarget.selectionEnd === 0) {
      e.preventDefault();
      focusNext.current = { id: items[items.length - 1].id, atEnd: true };
      setItems([...items]);
    }
  };

  // A checked bullet grays out its sub-bullets too.
  let parentDone = false;
  const rows = items.map((it, index) => {
    if (it.indent === 0) parentDone = it.done;
    return { it, index, gray: it.done || (it.indent === 1 && parentDone) };
  });

  const bullet = (it: Pick<Item, "indent" | "done">, gray: boolean) =>
    it.done ? (
      <Box as={FaCheck} boxSize="0.7em" color={muted} />
    ) : it.indent === 0 ? (
      <Box w="0.45em" h="0.45em" borderRadius="full" bg={gray ? muted : accent} />
    ) : (
      <Box w="0.4em" h="0.4em" borderRadius="full" border="1.5px solid" borderColor={gray ? muted : accent} />
    );

  const lineInput = {
    variant: "unstyled",
    size: "sm",
    fontSize: "2.1vh",
    lineHeight: 1.35,
    rows: 1,
    resize: "none",
    overflow: "hidden",
    minH: 0,
    py: "0.15em",
    px: 0,
    minW: 0,
    flex: 1,
  } as const;

  return (
    <VStack ref={panelRef} w="100%" h="100%" spacing={0} align="stretch" px="1.4vw" py="1.6vh" textAlign="left">
      <HStack spacing="0.5em" color={muted} fontSize="1.6vh" fontWeight="semibold" letterSpacing="0.04em" pb="0.8vh" borderBottom="1px solid" borderColor={divider}>
        <FaRegStickyNote />
        <Text>NOTES</Text>
      </HStack>
      <Box flex={1} minH={0} overflowY="auto" pt="0.8vh" sx={{ scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } }}>
        {rows.map(({ it, index, gray }) => (
          <HStack key={it.id} spacing="0.5em" pl={it.indent ? "1.3em" : 0} align="flex-start">
            <Box
              as="button"
              type="button"
              onClick={() => toggle(it.id)}
              w="1.1em"
              h={FIRST_LINE}
              flexShrink={0}
              display="flex"
              alignItems="center"
              justifyContent="center"
              cursor="pointer"
              aria-label={it.done ? `Uncheck ${it.text}` : `Check off ${it.text}`}
              title={it.done ? "Uncheck" : "Check off"}
            >
              {bullet(it, gray)}
            </Box>
            <Textarea
              {...lineInput}
              ref={(el: HTMLTextAreaElement | null) => {
                if (el) inputs.current.set(it.id, el);
                else inputs.current.delete(it.id);
              }}
              value={it.text}
              color={gray ? muted : undefined}
              onChange={(e) => update(it.id, { text: e.target.value })}
              onKeyDown={(e) => onItemKey(e, index)}
              onBlur={() => {
                // A line left empty goes away when you move off it.
                if (it.text === "" && latest.current.some((x) => x.id === it.id)) change(normalize(latest.current.filter((x) => x.id !== it.id)));
              }}
            />
          </HStack>
        ))}
        {/* The always-there line for adding a new item. */}
        <HStack spacing="0.5em" pl={draftIndent ? "1.3em" : 0} align="flex-start" opacity={draft ? 1 : 0.7}>
          <Box w="1.1em" h={FIRST_LINE} flexShrink={0} display="flex" alignItems="center" justifyContent="center">
            {bullet({ indent: draftIndent, done: false }, true)}
          </Box>
          <Textarea
            {...lineInput}
            ref={draftRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onDraftKey}
            placeholder={loaded ? "Add a note" : ""}
            _placeholder={{ color: muted }}
          />
        </HStack>
      </Box>
    </VStack>
  );
}
