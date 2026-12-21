import { Box, Flex, HStack, Input, Slider, SliderFilledTrack, SliderThumb, SliderTrack, Text, VStack } from "@chakra-ui/react";
import { useState, type KeyboardEvent } from "react";
import { FaBroadcastTower, FaCheck, FaSave, FaSpotify, FaTimes } from "react-icons/fa";
import LoginButton from "./LoginButton";
import { RADIO_TILE_COLORS, clock } from "../services/radio-format";
import { usePlayer, type Station } from "../services/player-context";

/**
 * Station picker for the box where the calendar was: radio stations and saved
 * YouTube videos as a grid of tiles, a scrubber with a save-position button, a
 * box to add YouTube links, and an Open Spotify button. YouTube stations play
 * as audio only (the player is hidden). The small
 * radio box above shows and controls whatever is selected here.
 *
 * Also keeps the Google sign-in button (it used to sit in the calendar's
 * header, and the mic list needs it).
 */

/** Small x in a video tile's corner. Double-click removes the video; a single click only arms it (turns red) as a hint. */
function RemoveButton({ name, onRemove }: { name: string; onRemove: () => void }) {
  const [armed, setArmed] = useState(false);
  return (
    <Box
      as="span"
      role="button"
      aria-label={`Remove ${name} (double-click)`}
      title="Double-click to remove"
      position="absolute"
      top="0.25em"
      right="0.25em"
      w="1.3em"
      h="1.3em"
      borderRadius="full"
      bg={armed ? "red.500" : "blackAlpha.600"}
      color="white"
      display="flex"
      alignItems="center"
      justifyContent="center"
      fontSize="0.7em"
      cursor="pointer"
      onClick={(e: React.MouseEvent) => {
        e.stopPropagation();
        setArmed(true);
        window.setTimeout(() => setArmed(false), 1500);
      }}
      onDoubleClick={(e: React.MouseEvent) => {
        e.stopPropagation();
        onRemove();
      }}
    >
      <FaTimes />
    </Box>
  );
}

function Tile({ station, index, selected, onSelect, onRemove }: { station: Station; index: number; selected: boolean; onSelect: () => void; onRemove?: () => void }) {
  const isVideo = station.type === "youtube";
  return (
    <Box
      as="button"
      type="button"
      onClick={onSelect}
      w="100%"
      h="100%"
      borderRadius="0.7em"
      overflow="hidden"
      position="relative"
      background={isVideo ? `#222 center/cover url(https://i.ytimg.com/vi/${station.videoId}/mqdefault.jpg)` : RADIO_TILE_COLORS[index % RADIO_TILE_COLORS.length]}
      boxShadow={selected ? "0 0 0 3px white, 0 0 0 5px rgba(0,0,0,0.35)" : "0 1px 3px rgba(0,0,0,0.3)"}
      color="white"
      title={station.name}
      aria-label={station.name}
      aria-pressed={selected}
      cursor="pointer"
    >
      {isVideo && onRemove && <RemoveButton name={station.name} onRemove={onRemove} />}
      {isVideo ? (
        <Text
          position="absolute"
          left={0}
          right={0}
          bottom={0}
          px="0.35em"
          py="0.2em"
          fontSize="0.55em"
          fontWeight="semibold"
          lineHeight={1.15}
          textAlign="left"
          noOfLines={2}
          bg="linear-gradient(transparent, rgba(0,0,0,0.8))"
        >
          {station.name}
        </Text>
      ) : (
        <Flex direction="column" align="center" justify="center" h="100%" gap="0.15em">
          <FaBroadcastTower size="0.9em" />
          <Text fontSize="0.8em" fontWeight="bold" lineHeight={1}>
            {station.name}
          </Text>
        </Flex>
      )}
    </Box>
  );
}

/**
 * listenOnly (the RadioPlayer site on GitHub Pages): just the tiles and the
 * scrubber -- no save, link box, Spotify, sign-in or remove buttons, which all need
 * hub-api on this PC.
 */
export default function RadioPanel({ isDarkMode, phone = false, listenOnly = false }: { isDarkMode: boolean; phone?: boolean; listenOnly?: boolean }) {
  const player = usePlayer();
  const { stations, current, time, duration } = player;
  const isVideo = current.type === "youtube";
  const [drag, setDrag] = useState<number | null>(null);
  const [url, setUrl] = useState("");
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState(false);
  const [spotifyState, setSpotifyState] = useState<"idle" | "busy" | "error">("idle");

  const muted = isDarkMode ? "whiteAlpha.700" : "blackAlpha.700";
  const control = isDarkMode ? "whiteAlpha.200" : "whiteAlpha.700";

  const submit = async (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || !url.trim() || adding) return;
    setAdding(true);
    setMessage(null);
    try {
      const added = await player.addYouTube(url.trim());
      setMessage({ text: `Added: ${added.name}` });
      setUrl("");
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : "Couldn't add that link", error: true });
    } finally {
      setAdding(false);
    }
  };

  const save = async () => {
    try {
      await player.savePosition();
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1500);
    } catch (err) {
      console.error(err);
      setMessage({ text: "Couldn't save the position", error: true });
    }
  };

  const openSpotify = () => {
    setSpotifyState("busy");
    player
      .openSpotify()
      .then(() => setSpotifyState("idle"))
      .catch((err) => {
        console.error(err);
        setSpotifyState("error");
        window.setTimeout(() => setSpotifyState("idle"), 2000);
      });
  };

  return (
    <VStack w="100%" h={phone ? "auto" : "100%"} spacing="0.6em" p="0.8em" align="stretch" position="relative">
      {/* All stations as a grid filling the panel; scrolls down if there are more than fit.
          On the phone the panel sizes to its tiles, up to four rows (five on RadioPlayer,
          which has the screen to itself), then scrolls. */}
      <Box
        flex={phone ? undefined : 1}
        maxH={phone ? (listenOnly ? "calc(5 * 3.4em + 4 * 0.5em + 10px)" : "calc(4 * 3.4em + 3 * 0.5em + 10px)") : undefined}
        minH={0}
        overflowY="auto"
        p="5px"
        sx={{ scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } }}
      >
        <Box
          display="grid"
          // Kiosk: tiles keep a fixed width (what they measured when this panel was
          // twice as wide), centred; the phone's tiles still stretch to fill.
          gridTemplateColumns={phone ? "repeat(auto-fill, minmax(5.2em, 1fr))" : "repeat(auto-fill, 5.235em)"}
          justifyContent={phone ? undefined : "center"}
          gridAutoRows="3.4em"
          gap="0.5em"
        >
          {stations.map((s, i) => (
            <Tile
              key={s.id}
              station={s}
              index={i}
              selected={s.id === current.id}
              onSelect={() => player.select(s.id)}
              onRemove={
                listenOnly
                  ? undefined
                  : () =>
                      player.removeStation(s.id).catch((err) => {
                        console.error(err);
                        setMessage({ text: "Couldn't remove that video", error: true });
                      })
              }
            />
          ))}
        </Box>
      </Box>

      {/* The YouTube player has to exist to play audio, but isn't shown. */}
      <Box ref={player.attachVideo} position="absolute" w="1px" h="1px" overflow="hidden" opacity={0} pointerEvents="none" aria-hidden="true" />

      {/* Scrubber + save-as-play-from-point. Only does anything for YouTube stations. */}
      <HStack spacing="0.6em" opacity={isVideo ? 1 : 0.4} fontSize="0.75em" fontWeight="semibold">
        <Text w="3.6em" textAlign="right" color={muted}>
          {isVideo ? clock(drag ?? time) : "LIVE"}
        </Text>
        <Slider
          aria-label="Position in video"
          flex={1}
          min={0}
          max={Math.max(1, duration)}
          step={1}
          value={isVideo ? drag ?? time : 0}
          isDisabled={!isVideo || !duration}
          onChange={(v) => setDrag(v)}
          onChangeEnd={(v) => {
            player.seek(v);
            setDrag(null);
          }}
          focusThumbOnChange={false}
        >
          <SliderTrack bg={isDarkMode ? "whiteAlpha.300" : "blackAlpha.200"}>
            <SliderFilledTrack bg="red.400" />
          </SliderTrack>
          <SliderThumb boxSize="0.9em" />
        </Slider>
        <Text w="3.6em" color={muted}>
          {isVideo ? clock(duration) : ""}
        </Text>
        {!listenOnly && (
        <Box
          as="button"
          type="button"
          onClick={save}
          disabled={!isVideo || !player.canEdit}
          w="2.2em"
          h="2.2em"
          flexShrink={0}
          borderRadius="0.5em"
          bg={control}
          color={saved ? "green.500" : muted}
          display="flex"
          alignItems="center"
          justifyContent="center"
          aria-label="Save position as the play-from point"
          title={isVideo && current.type === "youtube" ? `Save ${clock(time)} as the play-from point (now ${clock(current.position)})` : "Save position"}
          cursor={isVideo ? "pointer" : "default"}
        >
          {saved ? <FaCheck /> : <FaSave />}
        </Box>
        )}
      </HStack>

      {/* Paste a YouTube link, press Enter to add it as a station; Spotify and sign-in beside it,
          wrapping under the link box when the panel is too narrow for one row. */}
      {!listenOnly && (
      <HStack spacing={0} gap="0.5em" align="flex-start" flexWrap="wrap">
      <Box flex={1} minW="12em">
        <Input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={submit}
          isDisabled={!player.canEdit || adding}
          placeholder={adding ? "Adding..." : "Paste a YouTube link and press Enter"}
          size="sm"
          borderRadius="0.6em"
          bg={control}
          border="none"
          _placeholder={{ color: muted }}
        />
        {message && (
          <Text fontSize="0.7em" mt="0.2em" color={message.error ? "red.500" : muted} noOfLines={1}>
            {message.text}
          </Text>
        )}
      </Box>
        <Box
          as="button"
          type="button"
          onClick={openSpotify}
          flexShrink={0}
          h="2em"
          px="0.7em"
          borderRadius="0.6em"
          bg={spotifyState === "error" ? "red.500" : "#1DB954"}
          opacity={spotifyState === "busy" ? 0.7 : 1}
          color="white"
          display="flex"
          alignItems="center"
          gap="0.35em"
          aria-label="Open Spotify"
          title="Open Spotify"
          cursor="pointer"
        >
          <FaSpotify size="1.1em" />
          <Text fontSize="0.7em" fontWeight="bold" lineHeight={1}>
            Spotify
          </Text>
        </Box>
        <Box flexShrink={0} pt="2px">
          <LoginButton />
        </Box>
      </HStack>
      )}
    </VStack>
  );
}
