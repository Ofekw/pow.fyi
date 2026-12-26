---
name: Pow.fyi
description: "Alpenglow: a ski-film horizon and a precise, dark forecast sheet."
colors:
  primary: "#ffac86"
  accent: "#9eddf7"
  chart-past: "#898bc6"
  chart-am: "#ffd183"
  chart-night: "#b398ff"
  chart-rain: "#63d4ba"
  chart-temp-high: "#ff997b"
  chart-temp-low: "#86a5ff"
  chart-freezing: "#8cdbef"
  warning: "#ffca8d"
  success: "#84e4c4"
  danger: "#ff9ca8"
  bg: "#151827"
  surface: "#1c2135"
  surface-raised: "#22293f"
  surface-alt: "#333c59"
  border: "#39415b"
  text: "#f7f8ff"
  text-muted: "#bac3dc"
typography:
  display:
    fontFamily: "'Archivo Variable', sans-serif"
    fontSize: "clamp(2.5rem, 4vw, 3.5rem)"
    fontWeight: 830
    lineHeight: 1
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "'Archivo Variable', sans-serif"
    fontSize: "clamp(1.25rem, 2vw, 1.55rem)"
    fontWeight: 730
    lineHeight: 1.12
    letterSpacing: "-0.025em"
  title:
    fontFamily: "'Archivo Variable', sans-serif"
    fontSize: "clamp(1.0625rem, 1.6vw, 1.375rem)"
    fontWeight: 720
    lineHeight: 1.12
    letterSpacing: "-0.025em"
  body:
    fontFamily: "'Archivo Variable', sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "'Archivo Variable', sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.3
  snow-total:
    fontFamily: "'Archivo Variable', sans-serif"
    fontSize: "1.125rem"
    fontWeight: 780
    lineHeight: 1.3
rounded:
  key: "2px"
  sm: "4px"
  segment: "5px"
  md: "8px"
  search: "10px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  2xl: "48px"
  gutter: "clamp(16px, 4vw, 48px)"
components:
  masthead:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.text}"
  preference-button:
    textColor: "{colors.text-muted}"
    rounded: "{rounded.md}"
    padding: "0 12px"
  preference-button-hover:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text}"
  favorite-button:
    textColor: "{colors.text-muted}"
    size: "44px"
  favorite-button-active:
    textColor: "{colors.warning}"
  resort-search:
    backgroundColor: "{colors.text}"
    textColor: "{colors.bg}"
    rounded: "{rounded.search}"
    height: "56px"
    width: "100%"
    padding: "8px 117px 8px 48px"
  snow-window:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "3px"
  segment:
    textColor: "{colors.text-muted}"
    rounded: "{rounded.segment}"
    padding: "7px 14px"
  segment-checked:
    backgroundColor: "{colors.surface-alt}"
    textColor: "{colors.text}"
  day-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "14px 0"
  day-card-hover:
    backgroundColor: "{colors.surface-alt}"
  day-card-pressed:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.bg}"
  day-amounts:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text}"
  day-total:
    typography: "{typography.snow-total}"
    textColor: "{colors.accent}"
---

# Design System: Pow.fyi

## Overview

**Creative North Star: "Alpenglow"**

A peach sun, cut-paper peaks and broad lettering borrow the opening frame of a ski film. The ridge fades into indigo before it reaches the figures. The forecast gets the quiet part of the frame.

Keep the dawn sky on the finder. Each resort has its own silhouette, drawn from the terrain of the ski area or a familiar view from its slopes. Frame the crest and distinctive details like Whistler's red gondolas together, even on a phone. Use the shared rock, facet, slope and ice colors so the mountain follows the light.

The light, clouds and precipitation belong to the selected elevation **now**, not the selected forecast day. Leave the ridge unlit when the weather is unknown. Keep motion inside the illustration and preserve the weather cues in a still frame.

Read down a column to compare mountains, then across a row to compare days. Tight labels, aligned numbers and a single warm selection make the same information useful at a glance and under close inspection.

**Key Characteristics:**
- Angular scenery, restrained controls and an uninterrupted indigo field.
- Ice blue for forecast snow, peach for the chosen day.
- Tabular figures and labeled periods at both chart and summary scale.

## Colors

Light from the ridge becomes a small set of signals on the forecast sheet.

### Primary
- **Sun Peach** marks the sun, wordmark dot, search focus and selected date. A solid fill marks the pressed day; the corresponding timeline column takes a faint tint.

### Secondary
- **Ice Blue** carries snow totals, daytime bars, links, keyboard focus and zoom handles. The snow series shares the accent rather than defining another blue.

### Tertiary
- **Dusk Violet** recedes for past bars. **Morning Gold** and **Night Lilac** flank the daytime blue. Match each swatch to a written period; the periods change with the snow window.
- **Rain Mint**, **High Coral**, **Low Periwinkle** and **Freezing Cyan** separate weather series. Keep canvas and CSS colors in sync.
- **Star Amber** marks favorites, **Mint** confirms sharing and **Rose** signals errors.

### Neutral
- **Night Indigo** is the field and the ink on light fills. **Slate**, **Raised Slate** and **Active Slate** distinguish resting controls, persistent readings and checked segments. **Blue Grey** rules separate rows.
- **Snow White** carries primary text and inverts the search field. **Haze** keeps places, dates, units and axis labels legible without competing with totals.

**The Snow and Selection Rule.** Forecast totals take ice blue; the chosen day takes peach. On solid peach, switch every figure and icon to indigo.

## Typography

**Display and body:** Archivo Variable, with a sans-serif fallback. Width changes the voice: the heavy, slanted wordmark stretches wide (116%, skew −8°), while the tightly tracked display contracts slightly (95%).

### Hierarchy
- **Display** sets the scale for short titles. Long mountain names use a smaller fluid range and wrap.
- **Headline** introduces a chart or section. Keep its unit or date lighter and smaller on the same line when space permits.
- **Title** identifies a mountain within a comparison. **Body** gives explanations more leading.
- **Label** names a measure. **Snow total** gives its value more weight than the neighboring period amounts. Axis and legend text stays in the same family (12px), with larger tooltip text (13px).

**The Same Column Rule.** Use tabular numerals. Keep the unit with its number and align like measures across mountains.

## Layout

Center a working width (1120px) inside fluid gutters. Comparing three, four or five resorts widens it to 1400, 1600 or 1800px. Use the small steps for keys and labels, medium for row padding, and larger intervals between groups. Equal tracks share a baseline; flexible name columns absorb long place names.

When shared headings no longer fit (939px and below), label each comparison in place. At phone widths (649px and below), move the mini chart to a full row. Paired plots and the selected reading reflow at 800px; the timeline stacks at 740px. Shorten the sticky bar at 640px, keeping its controls accessible.

## Elevation & Depth

Most depth comes from changes in indigo and thin rules. The reading sticks immediately below the masthead on a lighter plane. A soft shadow separates the light search field from the ridge; a deeper one lifts menus and popovers. Confined chart tooltips use a smaller shadow and move away from the pointer.

**The One Sheet Rule.** Separate comparable rows with a rule, not a stack of floating cards.

## Shapes

Keep sharp peaks and the circular sun in the illustration and mark. Controls are shallow rounded rectangles: inset segments fit just inside their shared frame. Period keys are small squares. Bars have softly rounded tops and flat feet on a common baseline.

## Components

### Navigation and buttons
The mountain mark and slanted name form one home link. Muted preference buttons brighten on a raised fill when hovered or expanded. Shorten labels before hiding the wordmark text. Give the independent star a square target (44px); fill it when saved. Keyboard focus normally uses an ice-blue outline (2px).

### Search
Use dark type on a light field with a leading lens and a divided Nearby action. Focus draws a peach outline (3px, offset 3px). Results return to dark slate; pointer hover and keyboard selection share the same lighter row.

### Segmented controls
Snow window and elevation are radio groups. Brighten labels on hover, fill the checked segment and outline the focused one. Keep elevation values smaller than band names and make the time ranges available beside the snow window.

### Comparisons and days
The linked favorite row gains a slate background on hover; its name and arrow turn blue on hover or focus. Keep the star separate from the link. Day buttons share one strip with equal widths. Stack high and low temperatures on narrow screens. The selected reading repeats the date, elevation, total, keyed periods and temperatures.

On a resort page, compared resorts stand in equal columns split by a thin rule, each at least 224px wide (300px on phones). They keep the single page's section order and line up by date. Columns that don't fit scroll sideways together, while names and selected readings stay in view.

### Timelines and plots
Use aligned period bars and named keys even at miniature scale. Compare favorites on one shared scale so the same amount of snow has the same height in every row. Compared resorts share a scale on every graph. On detailed plots, use dashed guides, compact ticks, wrapping legends and full labels in tooltips and zoom handles. Preserve series toggles and zoom. Respect reduced motion for the ridge entrance, scrolling and loading shimmer.

## Do's and Don'ts

### Do:
- **Do** carry the selected date from the day button into the reading and timeline.
- **Do** repeat units and period names where a shared heading disappears.
- **Do** show a dash or an unavailable message when a reading is missing.

### Don't:
- **Don't** use peach for every checked control; quieter slate segments leave the chosen day distinct.
- **Don't** turn a missing forecast into zero snow.
- **Don't** remove legends or hide chart interactions to fit a phone.
