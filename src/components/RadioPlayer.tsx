import { Box, Icon, Text } from '@chakra-ui/react';
import { FaPlay, FaPause } from 'react-icons/fa';
import { usePlayer } from '../services/player-context';

/**
 * The small now-playing box: the whole box is the play/pause button, showing
 * the selected station's name. Stations are picked in RadioPanel; volume is the
 * RadioVolume box in the header. Playback itself lives in PlayerProvider.
 */
export default function RadioPlayer( {isPortrait: _isPortrait}: {isPortrait: boolean} ) {
  const { current, isPlaying, togglePlay } = usePlayer();

  return (
    <Box
      as="button"
      type="button"
      onClick={togglePlay}
      w="100%"
      h="100%"
      px={2}
      display="flex"
      flexDirection="column"
      alignItems="center"
      justifyContent="center"
      gap="0.5em"
      cursor="pointer"
      transition="background 0.15s ease"
      _hover={{ bg: 'whiteAlpha.200' }}
      _active={{ bg: 'blackAlpha.50' }}
      aria-label={`${isPlaying ? 'Pause' : 'Play'} ${current.name}`}
      title={isPlaying ? 'Pause' : 'Play'}
    >
      <Text fontSize={current.type === 'youtube' ? '0.8em' : '1.15em'} fontWeight="semibold" lineHeight={1.15} noOfLines={2} textAlign="center" maxW="100%">
        {current.name}
      </Text>
      <Icon as={isPlaying ? FaPause : FaPlay} boxSize="1.4em" />
    </Box>
  )
}
