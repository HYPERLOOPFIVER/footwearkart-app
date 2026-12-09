import { Search, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import GlassMaterial from './GlassMaterial';

type Props = { progress: SharedValue<number>; active: boolean; onOpen: () => void; onClose: () => void; onSubmit: (value: string) => void };

export default function SearchBar({ progress, active, onOpen, onClose, onSubmit }: Props) {
  const [value, setValue] = useState('');
  const inputRef = useRef<TextInput>(null);
  const buttonStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.35, 1], [1, 0.2, 0]),
    transform: [{ scale: interpolate(progress.get(), [0, 1], [1, 0.84]) }],
  }));
  const inputStyle = useAnimatedStyle(() => ({
    width: interpolate(progress.get(), [0, 1], [0, 180]),
    opacity: interpolate(progress.get(), [0, 0.25, 1], [0, 0, 1]),
  }));
  const closeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.55, 1], [0, 0, 1]),
    transform: [{ scale: interpolate(progress.get(), [0, 1], [0.75, 1]) }],
  }));

  const open = () => {
    onOpen();
    setTimeout(() => inputRef.current?.focus(), 220);
  };
  const close = () => {
    inputRef.current?.blur();
    setValue('');
    onClose();
  };

  return (
    <View style={styles.wrap}>
      <Animated.View style={[styles.buttonShell, buttonStyle]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Search footwear" onPress={open} style={styles.button}>
          <Search size={20} color="#35332D" strokeWidth={1.8} />
        </Pressable>
      </Animated.View>
      <Animated.View pointerEvents={active ? 'auto' : 'none'} style={[styles.inputShell, inputStyle]}>
        <GlassMaterial radius={24} intensity={30} style={styles.inputGlass}>
          <TextInput ref={inputRef} accessibilityLabel="Search footwear catalog" autoCapitalize="none" autoCorrect={false} returnKeyType="search" placeholder="Search footwear" placeholderTextColor="#77736B" value={value} onChangeText={setValue} onSubmitEditing={() => onSubmit(value.trim())} style={styles.input} />
        </GlassMaterial>
      </Animated.View>
      <Animated.View style={[styles.closeShell, closeStyle]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close search" onPress={close} style={styles.closeButton}>
          <X size={18} color="#48463F" />
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: 52, height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  buttonShell: { position: 'absolute', right: 0, width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  button: { width: 50, height: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 25, borderWidth: 1, borderColor: 'rgba(255,255,255,0.85)', backgroundColor: 'rgba(251,250,247,0.88)' },
  inputShell: { position: 'absolute', right: 0, height: 46, overflow: 'hidden', borderRadius: 24 },
  inputGlass: { flex: 1, borderRadius: 24, justifyContent: 'center' },
  input: { flex: 1, paddingHorizontal: 15, color: '#211F1A', fontSize: 12 },
  closeShell: { position: 'absolute', right: -3, width: 34, height: 46, alignItems: 'center', justifyContent: 'center' },
  closeButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.88)' },
});
