import React from 'react';
import { BlurView } from 'expo-blur';
import { NativeGlassNav } from '../../../packages/ui/NativeGlassNav';
import { clinicTabs } from './clinicTabs';
export { clinicTabs };
function GlassBlur({ style }) {
  return <BlurView style={style} intensity={52} tint="light" experimentalBlurMethod="dimezisBlurView" />;
}
export function ClinicNav(props) {
  return <NativeGlassNav {...props} items={clinicTabs} fonts={['V650', 'V810']} Blur={GlassBlur} />;
}
