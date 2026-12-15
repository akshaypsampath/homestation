import { Flex, Text, HStack } from "@chakra-ui/react"
import { useState, useEffect } from "react"
import { DateTime } from "luxon"
import type { ViewMode } from "./RightNowTomorrowToggle"
import { PrecipDrop, WeatherIcon } from "./WeatherIcon"

const baseUrl = 'https://api.weather.gov';
const userAgent = 'perfecttimeto.com/touchsomegrass, contact@perfecttimeto.com';

// Cells are spaced 2 hours apart (the NWS API only returns hourly data, so
// we sample every other period). "now" mode starts from the current hour;
// "tomorrow" mode starts at 7am tomorrow.
const CELL_COUNT = 9;
const HOUR_STEP = 2;
const TOMORROW_START_HOUR = 7;

// Condition icons are drawn by WeatherIcon (multicolor SVG); they replaced emoji, which rendered small and flat on the kiosk.


 const getGridPoint = async ({latitude, longitude}: any) => {
  try {
    const response = await fetch(`${baseUrl}/points/${latitude},${longitude}`, {
      headers: {
        'User-Agent': userAgent
      }
    });
    
    const data = await response.json();
    
    // Extract city and state from relativeLocation
    const city = data.properties.relativeLocation?.properties?.city || '';
    const state = data.properties.relativeLocation?.properties?.state || '';
    const cityState = city && state ? `${city}, ${state}` : `${latitude},${longitude}`;
    
    // Extract timezone
    const timezone = data.properties.timeZone || 'UTC';
    
    return {
      forecastOffice: data.properties.gridId,
      gridX: data.properties.gridX,
      gridY: data.properties.gridY,
      city: cityState,
      timezone: timezone
    };
  } catch (error) {
    throw new Error(`Failed to get grid points: ${error as string}`);
  }
}

const getForecastForGridPoint = async(forecastOffice: string, x: number, y: number) => {
  try {
    const response = await fetch(`${baseUrl}/gridpoints/${forecastOffice}/${x},${y}/forecast/hourly?units=us`, {
        headers: {
          'User-Agent': userAgent,
          'Feature-Flags':'forecast_temperature_qv,forecast_wind_speed_qv'
        }
      })
    const data = await response.json();
    return data;
  } catch (error) {
    throw new Error(`Failed to get hourly forecast: ${error as string}`);
  }
}

const getForecast = async(location: string) => {
  try {
    // Parse location - could be coordinates or location name
    let latitude: number, longitude: number;
    
    if (location.includes(',')) {
      // Location is coordinates
      [latitude, longitude] = location.split(',').map(coord => parseFloat(coord.trim()));
    } else {
      // For now, we'll need to geocode location names to coordinates
      // This is a simplified approach - in production you might want a geocoding service
      throw new Error('Location names not yet supported. Please use coordinates in format "latitude,longitude"');
    }

    // First get the grid points
    const { forecastOffice, gridX, gridY, city } = await getGridPoint({latitude, longitude});

    // Then get the hourly forecast
    const forecast = await getForecastForGridPoint(forecastOffice, gridX, gridY);

    return {
      success: true,
      location: {
        name: city,
        lat: latitude,
        long: longitude
      },
      data: forecast,
    };
  } catch (error) {
    return {
      success: false,
      location: { name: location, lat: 0, long: 0 },
      error: `Failed to get forecast: ${error as string}`,
    };
  }
}

export default function Weather( {isPortrait, isPhone = false, mode = 'now', isDarkMode = false}: {isPortrait: boolean; isPhone?: boolean; mode?: ViewMode; isDarkMode?: boolean} ) {
  const [forecast, setForecast] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchWeather = async () => {
      try {
        const data = await getForecast('40.6956073,-73.9157087');
        const periods = data.data.properties?.periods || [];

        // Anchor: current time in "now" mode, 7am tomorrow in "tomorrow" mode.
        const anchor = mode === 'tomorrow'
          ? DateTime.now().plus({ days: 1 }).set({ hour: TOMORROW_START_HOUR, minute: 0, second: 0, millisecond: 0 })
          : DateTime.now();

        // Filter to periods at/after the anchor, then sample every HOUR_STEP-th
        // one (periods are hourly) to get 2-hour-spaced cells starting at the anchor.
        const futurePeriods = periods.filter((period: any) => {
          const periodTime = DateTime.fromISO(period.startTime);
          return periodTime >= anchor;
        });
        const sampled = futurePeriods.filter((_: any, i: number) => i % HOUR_STEP === 0);

        setForecast(sampled.slice(0, CELL_COUNT));
      } catch (error) {
        console.error('Error fetching weather:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchWeather();
  }, [mode]);


  // "linear(to-t, blue.200, white)" : "linear(to-t, gray.400, white)"
  // Top of the gradient (where the time heading sits) is kept dark enough for
  // white text in every case -- night mode flips to near-black, and light
  // mode's night cards were darkened too since gray.600 was borderline.
  const cardGradient = (isDaytime: boolean) => {
    if (isDarkMode) return isDaytime ? "linear(to-t, blue.900, gray.900)" : "linear(to-t, gray.900, black)";
    return isDaytime ? "linear(to-t, blue.100, blue.600)" : "linear(to-t, gray.400, gray.700)";
  };
  // Rain chance in white (the drop beside it stays blue) and the wind accent, on the bottom row's dark pill.
  const PRECIP_COLOR = "white";
  const WIND_COLOR = "yellow.200";
  // Landscape sizes are in vh so the row scales with the 15vh weather strip; portrait keeps em.
  const sz = isPhone
    ? { time: "12px", icon: "26px", temp: "24px", value: "13px", unit: "9px", drop: "10px", radius: "20px", py: "8px" }
    : isPortrait
    ? { time: "1.1em", icon: "3em", temp: "2.6em", value: "0.95em", unit: "0.55em", drop: "0.8em", radius: "2.5em", py: "0.8em" }
    : { time: "1.6vh", icon: "4.6vh", temp: "5vh", value: "1.75vh", unit: "1vh", drop: "1.4vh", radius: "2.5vh", py: "1.1vh" };

  // Each cell: time, condition icon, temperature, then wind and rain chance
  // along the bottom with small unit labels.
  const forecastCards = forecast.map((item: any) => {
    const precipValue = item.probabilityOfPrecipitation?.value ?? 0;
    const temp = ((item.temperature.value) * 1.8 + 32).toFixed(0);
    const wind = ((item.windSpeed.value) * 0.621371).toFixed(0);
    return (
      <Flex
        key={item.number}
        direction="column"
        align="center"
        justify="space-between"
        h="100%"
        flex={isPhone ? "0 0 94px" : isPortrait ? 1 : undefined}
        w={isPhone || isPortrait ? undefined : "12%"}
        minW={0}
        py={sz.py}
        px="0.3em"
        borderRadius={sz.radius}
        overflow="hidden"
        bgGradient={cardGradient(item.isDaytime)}
        color="white"
        textShadow="0 1px 2px rgba(0,0,0,0.35)"
      >
        <Text fontSize={sz.time} fontWeight="semibold" lineHeight={1} whiteSpace="nowrap" opacity={0.92}>
          {DateTime.fromISO(item.startTime).toLocaleString(DateTime.TIME_SIMPLE)}
        </Text>
        {/* Icon and temperature side by side, so the temperature can be bigger. */}
        <HStack spacing="0.25em" align="center" justify="center">
          <WeatherIcon forecast={item.shortForecast} isDaytime={item.isDaytime} size={sz.icon} />
          <Text fontSize={sz.temp} fontWeight="bold" lineHeight={1}>{temp}°</Text>
        </HStack>
        {/* Dark pill so the accents stay readable on the pale bottom of the daytime gradients. */}
        <HStack w="92%" justify="space-evenly" spacing={0} lineHeight={1} fontWeight="semibold" bg="blackAlpha.500" borderRadius="full" py="0.3em">
          <Text fontSize={sz.value} color={WIND_COLOR} whiteSpace="nowrap">
            {wind}<Text as="span" fontSize={sz.unit} ml="0.15em">mph</Text>
          </Text>
          <HStack spacing="0.1em" color={PRECIP_COLOR} align="center">
            <PrecipDrop size={sz.drop} />
            <Text fontSize={sz.value} whiteSpace="nowrap">
              {precipValue}<Text as="span" fontSize={sz.unit}>%</Text>
            </Text>
          </HStack>
        </HStack>
      </Flex>
    )
  })

  if (loading) {
    return <Text>Loading weather...</Text>;
  }

  return (
    <>
      <Flex
        gap={1}
        w="100%"
        h="100%"
        justifyContent="space-between"
        alignItems="stretch"
        overflowX={isPhone ? "auto" : undefined}
        sx={isPhone ? { scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } } : undefined}
      >
        {forecastCards}
      </Flex>
    </> 
  )
}