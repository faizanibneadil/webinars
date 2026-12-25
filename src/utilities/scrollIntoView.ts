/**
 * As a `ref` on a message: scrolls to it once, when it appears. A form error sits at the end of
 * the form, which is below the screen on a phone.
 */
export const scrollIntoView = (el: HTMLElement | null) => {
  el?.scrollIntoView({ block: 'center' })
}
