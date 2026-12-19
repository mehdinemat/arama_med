# Arama design system

[Source tokens](../packages/theme/design-tokens.json) · [Component specimens](../design/components.svg) · [React primitives](../apps/therapist/src/components/index.tsx) · [Styles](../apps/therapist/src/theme/base.css)

## Identity

The mark combines an amber sun with a central leaf and two supporting pairs. Keep the mark and outlined Persian lettering together in the [wordmark](../packages/theme/assets/brand.svg). The [standalone mark](../packages/theme/assets/mark.svg) works at square sizes. Leave at least one sun diameter of clear space. The illustrated lake uses quiet negative space on its right for the appointment label. Keep white copy in the dark region. The [exercise illustrations](../packages/theme/assets/exercises/) use consistent simple objects for recognition and support age-neutral browsing. They are illustrative content, without validated clinical instructions.

## Foundations

- Use the warm background behind white group surfaces. Teal is the primary interaction color, mint indicates a soft selection. Blue, purple, amber and red indicate information, secondary context, attention and destructive/error states. A center's assigned color is independent of its appointment status. Preserve textual labels.
- Use Vazirmatn Variable at weights 400–800 with a typical 1.7 line height. Display is 28, large heading 23, section 18, subheading and field entry 16, body 15, detail 14, caption 13 and compact label 13 CSS pixels. Avoid letter spacing inside Persian words. Date and phone segments retain numeric reading order. Keep the reading and tab order RTL.
- The base column is 390 × 844. Side insets are 20 or 14 below 360. Use 4–8 for close relations, 12–16 for adjacent controls, 20–24 for sections and 32+ for full-screen breathing room. Respect display cutouts with safe-area insets. Keep device chrome out of the content.
- Controls use 14-radius corners, panels 18, featured artwork 23, sheets 28 at the top and pills fully rounded. Use the lowest shadow on small selected surfaces. Reserve the high shadow for floating feedback. The central create button has its own restrained shadow.
- Icon strokes are normally 1.8 on a 24-unit Lucide grid. Pair arrows with direction of travel. Use an upper-right chevron for Back. Mirror direction cues without mirroring clocks or digits.

## Component specifications

| Component and variant | Geometry and state | Interaction |
| --- | --- | --- |
| Header, Section | Sticky header at least 68 high. Section headings sit above content | Back right, optional action left. A root header has no back affordance |
| Button, IconButton | Primary, secondary, ghost, danger. Standard height 52, icon area 44. Disabled alpha 0.48 | Preserve labels when disabled. Tap feedback lasts 120 ms |
| Field, Input, Select, Textarea | Visible label, 6 gap, 52 minimum field height, 16 input text. Teal focus and red error | Show the error in place of hint. Support Persian and Latin digits in structured fields |
| Chips, Segment, Switch | Horizontally scrollable chips, fitted segment groups and 46 × 27 visual switch in a full row | Buttons expose pressed or checked state. Label activates the full row |
| DateField, TimeField | Seven Saturday-first columns and month/year controls. Hour and minute selects | Day commits immediately. Time commits on confirmation. Jalali display uses ISO dates internally |
| Navigation | Five equal positions. Create button 54 square with radius 19 | Four tabs retain visited roots. A repeated tap returns to the top. The middle action opens the six-choice sheet |
| Avatar, Row, Panel | Typically 44–52 portrait, leading area, flexible title and subtitle, optional trailing state | Show a monogram for new records. Privacy mode substitutes a neutral silhouette |
| Appointment and patient lists | Times and source strips in the day list. Age, next session and attention state in the directory | Whole row opens detail. Distinct appointment status and source text |
| ExerciseGrid and PlanPreview | Two columns with 12 gap, 1.46 preview ratio. Full-width review rows | Separate favorite or selection target. Expand to inspect instructions. Explicit arrows support reorder |
| Progress | Stacked counts with a striped missing segment. Compare equivalent periods | Summary, counts, accessible labels and tabular export accompany the chart |
| Sheet, confirmation, toast | At most 92% high, large top corners, scrim. Modal is anchored to the device above the scroll viewport | Focus, Tab cycling, close control, backdrop, Escape and swipe down on handle. Confirm separately. Announce feedback with status |
| Skeleton and Empty | Placeholder blocks on first load, centered empty explanation with optional action | Respect reduced motion. Provide retry, clear filters or creation where relevant |

### Repeated-use patterns

Use an underline for sections and a filled control for a mutually exclusive form value. The patient strip shows three equal positions and a separate list button. Use the four-item fitted variant for the exercise and plan libraries. The quick-add sheet pairs intake with booking above four list rows. A visit card has one detail action and two sibling shortcuts. Never nest another button inside a clickable row.

Use the controlLine token for standard field boundaries. Focus is visible on keyboard navigation. Standard field hints and errors use generated IDs. Keep 16-pixel text in editable controls. Home timing and schedule labels use isolated numeric runs. At compact widths, monthly chart ticks may use 12 pixels with a full spoken date range.

### Accessibility and handoff

The reference target for common controls is 44–52 CSS pixels. Seven-column layouts reclaim side insets at small widths. Test at 320 before reducing the minimum. For native delivery use platform hit regions and test at larger text scales. Recheck color contrast after changing any token. [WCAG contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) and [target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [Apple accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), [Android touch and contrast guidance](https://developer.android.com/guide/topics/ui/accessibility/apps) and [Material navigation](https://m3.material.io/components/navigation-bar/overview) informed these choices. Formal accessibility conformance remains unverified.

Import the component sheet, brand and individual vectors into a design file. Set Persian text to Vazirmatn and rebuild auto-layout variants from the table. SVG importers differ in Persian text handling, noise filters and symbol references. The React rendering and screenshots are visual references. This package contains no native Figma document or linked Figma library.
