import Feather from '@expo/vector-icons/Feather';
import { type Href, router, useGlobalSearchParams, usePathname } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from './motion';
import { colors } from './ui';

export type IconName = ComponentProps<typeof Feather>['name'];

const links: { title: string; icon: IconName; href: Href }[] = [
  { title: 'Today', icon: 'home', href: '/' },
  { title: 'My diary', icon: 'book-open', href: '/browse' },
  { title: 'Find a memory', icon: 'search', href: '/find' },
  { title: 'My day', icon: 'calendar', href: '/day' },
  { title: 'Call family', icon: 'phone', href: { pathname: '/contacts', params: { mode: 'family' } } },
  { title: 'Help me', icon: 'heart', href: { pathname: '/contacts', params: { mode: 'help' } } },
  { title: 'My profile', icon: 'user', href: '/profile' },
  { title: 'Check-in settings', icon: 'settings', href: '/settings' },
];

export function IconButton({ name, label, onPress }: { name: IconName; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
    <Feather name={name} size={22} color={colors.ink} />
  </Pressable>;
}

export function NavigationMenu() {
  const [open, setOpen] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));
  const reduced = useReducedMotion();
  const pathname = usePathname();
  const { mode } = useGlobalSearchParams<{ mode?: string }>();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(width - 32, 328);

  function animate(toValue: number, done?: () => void) {
    if (reduced) { progress.setValue(toValue); done?.(); return; }
    Animated.timing(progress, { toValue, duration: toValue ? 235 : 180, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' })
      .start(({ finished }) => { if (finished) done?.(); });
  }

  function close(target?: Href) {
    animate(0, () => {
      setOpen(false);
      if (target && target !== pathname) router.navigate(target);
    });
  }

  return <>
    <IconButton name="menu" label="Open navigation menu" onPress={() => { progress.setValue(0); setOpen(true); }} />
    <Modal transparent visible={open} onShow={() => animate(1)} onRequestClose={() => close()} animationType="none" statusBarTranslucent>
      <View style={styles.overlay} accessibilityViewIsModal>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: progress }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Dismiss navigation menu" style={StyleSheet.absoluteFill} onPress={() => close()} />
        </Animated.View>
        <Animated.View style={[styles.drawer, { width: drawerWidth, transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-drawerWidth, 0] }) }] }]}>
          <SafeAreaView style={styles.drawerSafe}>
            <View style={styles.drawerHeading}>
              <View style={styles.brand}><Feather name="anchor" size={23} color={colors.white} /></View>
              <Text accessibilityRole="header" style={styles.drawerTitle}>Anchor</Text>
              <IconButton name="x" label="Close navigation menu" onPress={() => close()} />
            </View>
            <ScrollView contentContainerStyle={styles.links}>
              {links.map(link => {
                const selected = link.href === pathname || (link.href === '/browse' && pathname === '/diary') ||
                  (pathname === '/contacts' && typeof link.href === 'object' && (mode === 'help' ? link.title === 'Help me' : link.title === 'Call family'));
                return <Pressable key={link.title} accessibilityRole="button" accessibilityLabel={link.title} accessibilityState={{ selected }} onPress={() => close(link.href)}
                  style={({ pressed }) => [styles.link, selected && styles.selected, pressed && styles.pressed]}>
                  <Feather name={link.icon} size={21} color={selected ? colors.blue : colors.muted} />
                  <Text style={[styles.label, selected && styles.selectedLabel]}>{link.title}</Text>
                </Pressable>;
              })}
            </ScrollView>
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  pressed: { opacity: 0.65 },
  overlay: { flex: 1 },
  scrim: { backgroundColor: 'rgba(13,31,51,0.55)' },
  drawer: { flex: 1, backgroundColor: colors.paper, borderTopRightRadius: 24, borderBottomRightRadius: 24, elevation: 14 },
  drawerSafe: { flex: 1 },
  drawerHeading: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderColor: colors.line },
  brand: { width: 44, height: 44, backgroundColor: colors.blue, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  drawerTitle: { flex: 1, color: colors.ink, fontFamily: 'serif', fontWeight: '700', fontSize: 25 },
  links: { padding: 12, gap: 4 },
  link: { paddingHorizontal: 12, minHeight: 53, borderRadius: 13, flexDirection: 'row', alignItems: 'center', gap: 13 },
  selected: { backgroundColor: colors.mist },
  label: { flex: 1, color: colors.ink, fontSize: 17, fontWeight: '600' },
  selectedLabel: { color: colors.blue, fontWeight: '700' },
});
