import { Image } from 'react-native'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'

type Props = {
  size?: number
  color?: string
}

/** The mark in the phone app is Bloom's flower; the component keeps Orca's name so merges stay small. */
export function OrcaLogo({ size = 24, color }: Props) {
  const colors = useMobileColors()
  return (
    <Image
      // The flower in one colour, white on nothing, 184 by 144.
      source={require('../../../assets/flower.png')}
      style={{ width: (size * 184) / 144, height: size, tintColor: color ?? colors.textPrimary }}
      resizeMode="contain"
    />
  )
}
