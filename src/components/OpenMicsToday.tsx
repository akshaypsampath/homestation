import { Box, Image, Text, Center } from "@chakra-ui/react";
import { useEffect, useState } from "react";
import { DateTime } from "luxon";
import { findDocumentByName, getDocumentImagesByDay, isAuthenticated } from "../services/google-auth-service";
import type { ViewMode } from "./RightNowTomorrowToggle";

const CREAM = '#f3ead9';

export default function OpenMicsToday({ isPortrait: _isPortrait, mode = 'now', isDarkMode = false }: { isPortrait: boolean; mode?: ViewMode; isDarkMode?: boolean }) {
  const primaryTextColor = isDarkMode ? CREAM : 'black';
  const mutedTextColor = isDarkMode ? 'whiteAlpha.700' : 'gray.400';
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchMicImage = async () => {
      if (!isAuthenticated()) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError(null);

        // Find the document by name
        console.log('Searching for document: small print Eye Candy Mic List - Fall 2025');
        const documentId = await findDocumentByName("small print Eye Candy Mic List - Fall 2025");
        console.log('Found document ID:', documentId);

        if (!documentId) {
          throw new Error('Document ID not found');
        }

        // Get images organized by day
        console.log('Fetching document images for ID:', documentId);
        const imagesByDay = await getDocumentImagesByDay(documentId);
        console.log('Retrieved images by day:', imagesByDay);

        // Get current day of the week (tomorrow's, in "tomorrow" mode)
        const targetDay = mode === 'tomorrow' ? DateTime.now().plus({ days: 1 }) : DateTime.now();
        const currentDay = targetDay.toFormat('EEEE'); // Full day name (Monday, Tuesday, etc.)
        console.log('Current day:', currentDay);
        
        // Find image for current day
        const dayImage = imagesByDay[currentDay];
        if (dayImage) {
          setImageUrl(dayImage);
        } else {
          throw new Error(`No image found for ${currentDay}`);
        }
      } catch (err) {
        console.error('Error fetching mic image:', err);
        const errorMessage = err instanceof Error ? err.message : 'Failed to load mic image';
        setError(errorMessage);
        console.error('Full error details:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchMicImage();

    // Re-fetch when authentication changes
    const handleAuthChange = () => {
      fetchMicImage();
    };
    
    window.addEventListener('googleAuthChange', handleAuthChange);

    return () => {
      window.removeEventListener('googleAuthChange', handleAuthChange);
    };
  }, [mode]);

  if (loading) {
    return (
      <Box w="100%" h="100%" display="flex" alignItems="center" justifyContent="center">
        <Text color={primaryTextColor}>Loading...</Text>
      </Box>
    );
  }

  if (error) {
    return (
      <Box w="100%" h="100%" display="flex" alignItems="center" justifyContent="center" p={4}>
        <Text fontSize="0.9em" color="red.300">{error}</Text>
      </Box>
    );
  }

  if (!isAuthenticated()) {
    return (
      <Box w="100%" h="100%" display="flex" alignItems="center" justifyContent="center" p={4}>
        <Text fontSize="0.9em" color={mutedTextColor}>Please sign in to view mic image</Text>
      </Box>
    );
  }

  if (!imageUrl) {
    return (
      <Box w="100%" h="100%" display="flex" alignItems="center" justifyContent="center" p={4}>
        <Text fontSize="0.9em" color={mutedTextColor}>No image found for today</Text>
      </Box>
    );
  }

  return (
    <Center w="100%" h="100%" p={4} borderRadius={30} overflow="hidden">
      <Image
        src={imageUrl}
        alt="Mic for today"
        maxW="100%"
        maxH="100%"
        objectFit="contain"
        borderRadius={12}
      />
    </Center>
  );
}

