import { cp, mkdir } from 'node:fs/promises'
// Publish the two independently built PWAs under sibling paths on one origin.
for (const [app, route] of [
  ['patient', 'patient'],
  ['therapist', 'arama'],
]) {
  await mkdir('dist/' + route, { recursive: true })
  await cp('apps/' + app + '/dist', 'dist/' + route, { recursive: true })
}
