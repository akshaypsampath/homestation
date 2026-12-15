import { Box, Flex, HStack, Text, VStack } from "@chakra-ui/react";
import { DateTime } from "luxon";
import { useEffect, useState } from "react";
import { FaRegCalendarAlt } from "react-icons/fa";
import { WeatherIcon } from "./WeatherIcon";

/**
 * Week-at-a-glance forecast in the style of Apple Weather's 10-day list: day,
 * condition icon (with rain chance under it), low, a bar showing where the
 * day's range sits within the whole week's, and high. The National Weather
 * Service (same source as the hourly cards in Weather.tsx) forecasts 7 days,
 * so this shows 7.
 */

const COORDS = "40.6956073,-73.9157087"; // same spot as Weather.tsx
const BASE_URL = "https://api.weather.gov";
const REFRESH_MS = 30 * 60 * 1000;
/** Rain chances below this aren't shown under the icon, like Apple's list. */
const PRECIP_SHOW_AT = 20;

interface NwsPeriod {
  startTime: string;
  isDaytime: boolean;
  temperature: number | { value: number | null; unitCode: string };
  probabilityOfPrecipitation?: { value: number | null };
  shortForecast: string;
}

interface Day {
  date: string;
  label: string;
  low: number;
  high: number;
  precip: number;
  forecast: string;
  isDaytime: boolean;
}

function fahrenheit(t: NwsPeriod["temperature"]): number {
  if (typeof t === "number") return t;
  const v = t.value ?? 0;
  return t.unitCode.includes("degC") ? v * 1.8 + 32 : v;
}

const localDate = (iso: string) => DateTime.fromISO(iso, { setZone: true }).toISODate() ?? "";

// Only the gridpoint forecast endpoints accept the Feature-Flags header; /points
// fails CORS with it, so it's opt-in per call.
async function fetchJson(url: string, withFlags = false) {
  const res = await fetch(url, withFlags ? { headers: { "Feature-Flags": "forecast_temperature_qv" } } : undefined);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

async function loadWeek(): Promise<{ days: Day[]; current: number | null }> {
  const points = await fetchJson(`${BASE_URL}/points/${COORDS}`);
  const { gridId, gridX, gridY } = points.properties;
  const grid = `${BASE_URL}/gridpoints/${gridId}/${gridX},${gridY}`;
  const [daily, hourly] = await Promise.all([fetchJson(`${grid}/forecast?units=us`, true), fetchJson(`${grid}/forecast/hourly?units=us`, true)]);
  const dailyPeriods: NwsPeriod[] = daily.properties?.periods ?? [];
  const hourlyPeriods: NwsPeriod[] = hourly.properties?.periods ?? [];

  const today = DateTime.now().toISODate();
  const dates = [...new Set(dailyPeriods.map((p) => localDate(p.startTime)))].filter((d) => d >= (today ?? ""));

  const days: Day[] = [];
  for (const date of dates) {
    const periods = dailyPeriods.filter((p) => localDate(p.startTime) === date);
    const hours = hourlyPeriods.filter((p) => localDate(p.startTime) === date).map((p) => fahrenheit(p.temperature));
    const dayPeriod = periods.find((p) => p.isDaytime);
    const nightTemps = periods.filter((p) => !p.isDaytime).map((p) => fahrenheit(p.temperature));
    // Day period gives the high and night periods the low; the hourly data
    // fills in whichever is missing (e.g. no daytime period left late tonight).
    const high = Math.max(dayPeriod ? fahrenheit(dayPeriod.temperature) : -Infinity, ...hours);
    const low = Math.min(...nightTemps, ...hours, ...(dayPeriod && !nightTemps.length && !hours.length ? [fahrenheit(dayPeriod.temperature)] : []));
    if (!Number.isFinite(high) || !Number.isFinite(low)) continue;
    const main = dayPeriod ?? periods[0];
    days.push({
      date,
      label: date === today ? "Today" : DateTime.fromISO(date).toFormat("ccc"),
      low: Math.round(low),
      high: Math.round(high),
      precip: Math.max(0, ...periods.map((p) => p.probabilityOfPrecipitation?.value ?? 0)),
      forecast: main.shortForecast,
      isDaytime: main.isDaytime,
    });
  }
  const current = hourlyPeriods.length ? Math.round(fahrenheit(hourlyPeriods[0].temperature)) : null;
  return { days: days.slice(0, 7), current };
}

// Temperature -> bar color, blue (cold) through green and yellow to red (hot).
const STOPS: [number, string][] = [
  [20, "#5B8DEF"],
  [35, "#4FC3F7"],
  [50, "#4DD0A6"],
  [62, "#B5E05A"],
  [72, "#FFD23F"],
  [82, "#FF9F40"],
  [92, "#F2544B"],
];
function colorFor(t: number): string {
  if (t <= STOPS[0][0]) return STOPS[0][1];
  for (let i = 1; i < STOPS.length; i++) if (t <= STOPS[i][0]) return STOPS[i][1];
  return STOPS[STOPS.length - 1][1];
}

export default function WeeklyForecast({ isDarkMode, isPhone = false }: { isDarkMode: boolean; isPhone?: boolean }) {
  // Kiosk sizes follow the screen height; the phone layout scrolls, so fixed px there.
  const fs = isPhone ? { pad: "14px", head: "12px", headPb: "6px", row: "19px" } : { pad: "1.6vh", head: "1.6vh", headPb: "0.8vh", row: "2.5vh" };
  const [days, setDays] = useState<Day[]>([]);
  const [current, setCurrent] = useState<number | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const load = () =>
      loadWeek()
        .then((w) => {
          setDays(w.days);
          setCurrent(w.current);
          setError(false);
        })
        .catch((err) => {
          console.error("Weekly forecast failed:", err);
          setError(true);
        });
    load();
    const interval = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(interval);
  }, []);

  const muted = isDarkMode ? "whiteAlpha.600" : "blackAlpha.600";
  const divider = isDarkMode ? "whiteAlpha.200" : "blackAlpha.200";
  const track = isDarkMode ? "whiteAlpha.300" : "blackAlpha.200";
  const precipColor = isDarkMode ? "#6EC6FF" : "#1E7FD8";

  if (!days.length) {
    return (
      <Flex w="100%" h="100%" align="center" justify="center">
        <Text fontSize="0.9em" color={muted}>
          {error ? "Couldn't load the weekly forecast" : "Loading forecast..."}
        </Text>
      </Flex>
    );
  }

  const weekLow = Math.min(...days.map((d) => d.low));
  const weekHigh = Math.max(...days.map((d) => d.high));
  const span = Math.max(1, weekHigh - weekLow);
  const pct = (t: number) => `${((t - weekLow) / span) * 100}%`;

  return (
    <VStack w="100%" h="100%" spacing={0} align="stretch" px={isPhone ? "14px" : "1.4vw"} py={fs.pad}>
      <HStack spacing="0.5em" color={muted} fontSize={fs.head} fontWeight="semibold" letterSpacing="0.04em" pb={fs.headPb} borderBottom="1px solid" borderColor={divider}>
        <FaRegCalendarAlt />
        <Text>{days.length}-DAY FORECAST</Text>
      </HStack>
      {days.map((d, i) => {
        const isToday = d.label === "Today";
        return (
          <Flex
            key={d.date}
            flex={1}
            align="center"
            gap="0.8vw"
            fontSize={fs.row}
            fontWeight="semibold"
            borderBottom={i < days.length - 1 ? "1px solid" : undefined}
            borderColor={divider}
          >
            <Text w="4.2em" textAlign="left">
              {d.label}
            </Text>
            <VStack spacing={0} w="2.6em" align="center" justify="center">
              <WeatherIcon forecast={d.forecast} isDaytime={d.isDaytime} size={d.precip >= PRECIP_SHOW_AT ? "1.5em" : "1.8em"} />
              {d.precip >= PRECIP_SHOW_AT && (
                <Text fontSize="0.55em" lineHeight={1} color={precipColor} fontWeight="bold">
                  {d.precip}%
                </Text>
              )}
            </VStack>
            <Text w="2.2em" textAlign="right" color={muted}>
              {d.low}°
            </Text>
            <Box flex={1} position="relative" h="0.32em" borderRadius="full" bg={track}>
              <Box
                position="absolute"
                top={0}
                bottom={0}
                left={pct(d.low)}
                right={`calc(100% - ${pct(d.high)})`}
                borderRadius="full"
                background={`linear-gradient(90deg, ${colorFor(d.low)}, ${colorFor(d.high)})`}
              />
              {isToday && current !== null && (
                <Box
                  position="absolute"
                  top="50%"
                  left={pct(Math.min(weekHigh, Math.max(weekLow, current)))}
                  w="0.5em"
                  h="0.5em"
                  transform="translate(-50%, -50%)"
                  borderRadius="full"
                  bg="white"
                  border="2px solid"
                  borderColor={isDarkMode ? "gray.800" : "gray.600"}
                  title={`Now ${current}°`}
                />
              )}
            </Box>
            <Text w="2.2em" textAlign="right">
              {d.high}°
            </Text>
          </Flex>
        );
      })}
    </VStack>
  );
}
