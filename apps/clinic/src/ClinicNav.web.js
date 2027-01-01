import React from 'react';
import { GlassNav } from '../../../packages/ui/GlassNav';
import { clinicTabs } from './clinicTabs';
export { clinicTabs };
export function ClinicNav({ active, onSelect }) {
  return <GlassNav items={clinicTabs} active={active} onSelect={onSelect} />;
}
