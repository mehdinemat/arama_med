import tokens from '../../design-tokens.json'
const style = document.documentElement.style
for (const [name, value] of Object.entries(tokens.color)) style.setProperty('--' + name, value)
for (const [name, value] of Object.entries(tokens.radii)) style.setProperty('--' + name, value + 'px')
for (const [name, value] of Object.entries(tokens.shadow)) style.setProperty('--shadow-' + name, value)
for (const [name, value] of Object.entries(tokens.font.scale))
  style.setProperty('--font-' + name, value + 'px')
