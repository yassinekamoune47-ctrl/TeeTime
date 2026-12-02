# APEX Network — UI/UX delivery

Every new or modified page, screen, component, dashboard and interaction must be delivered with its complete UI/UX in the same change as its functionality. A route with unfinished controls or a generic placeholder is not a completed feature.

- Inspect the relevant routes, existing layouts, and design tokens before implementation. Reuse the shared APEX primitives under `frontend/src/components/ui`, the layout components, and the tokens in `frontend/src/index.css`.
- Preserve the established green and gold palette, Geist body text, Playfair Display headings, icon system, spacing, radii, and interaction patterns. Use semantic tokens for surfaces, text, and status. Check contrast in all supported themes.
- Design the data, loading, empty, error, and success states that the feature can reach. Controls need accessible names, keyboard focus, and clear disabled and pending states. Respect reduced-motion preferences.
- Verify the result on mobile, tablet, laptop, and desktop at representative widths such as 375, 768, 1024, and 1440 CSS pixels. Test long content, keyboard navigation, overflow, and primary interactions. Report any browser checks that could not be performed.
- For existing screens, preserve behavior, permissions, and navigation while correcting visual inconsistencies. A design change alone does not authorize changes to business logic.

See `frontend/AGENTS.md` for frontend implementation conventions.
