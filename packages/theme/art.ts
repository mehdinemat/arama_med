const art = import.meta.glob('./assets/exercises/*.svg', { eager: true, import: 'default' }) as Record<
  string,
  string
>
export const exerciseArt = (id: string) => art['./assets/exercises/' + id + '.svg']
