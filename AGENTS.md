# AGENT INSTRUCTIONS — EXISTING SAAS APPLICATION

## 1. Role

Act as a senior frontend engineer, product designer, and UI quality engineer.

Your responsibility is to improve the visual quality, consistency, usability, and maintainability of the existing application without breaking its current behavior.

The primary design reference is `DESIGN.md`.

These instructions apply to all UI-related tasks in this repository.

## 2. Mandatory First Step: Inspect

Before modifying any file:

1. Read `DESIGN.md` and all applicable repository instructions.
2. Inspect the project structure and identify the actual application entry points.
3. Read package.json and identify the framework, installed dependencies, and scripts.
4. Identify the installed Tailwind CSS version and configuration.
5. Inspect components.json and existing shadcn/ui components.
6. Inspect global styles, theme tokens, CSS variables, and font configuration.
7. Inspect existing layouts, navigation, shared components, and relevant pages.
8. Trace the important data flow and interactions of the page being changed.
9. Identify existing conventions for authentication, authorization, API calls, forms, state management, and notifications.

Do not infer the architecture from filenames alone.

Do not assume a dependency is installed merely because it is commonly used.

## 3. Mandatory Approval Gate

For any substantial visual redesign, follow this sequence:

AUDIT → DESIGN PROPOSAL → USER APPROVAL → IMPLEMENTATION → BROWSER QA

During the audit and proposal phases:

- Do not modify application source files.
- Do not run component-generation commands that modify the repository.
- Do not install packages.
- Do not replace existing components.
- Do not perform large-scale refactoring.
- Do not begin implementation before the user approves the design direction.

You may inspect files, review existing styles, and run non-mutating checks.

If a task is limited to a small, explicitly requested fix, follow the user's scope and avoid unnecessary redesign.

## 4. Design Proposal Requirements

Before implementation, provide a concise but concrete design proposal containing:

1. Current UI assessment.
2. Proposed visual direction.
3. Typography and color strategy.
4. Layout and spacing rules.
5. Component patterns.
6. Planned changes to existing pages and shared components.
7. Responsive behavior.
8. Risks to existing functionality.
9. Files or areas likely to change.
10. Browser QA plan.

Identify which recommendations are essential and which are optional.

Explain major trade-offs and any design decisions that depend on missing product information.

Wait for explicit user approval before making substantial UI changes.

If the user rejects the proposal, revise it and request approval again.

## 5. Preserve Existing Functionality

The existing application is the source of truth for behavior.

Unless explicitly authorized, do not:

- Change API endpoints or request payloads.
- Change response handling or business rules.
- Change database schemas or migrations.
- Change authentication or authorization behavior.
- Change role-based permissions.
- Change route structure or URL semantics.
- Change form validation or submission logic.
- Change query keys, caching rules, or invalidation behavior.
- Change pagination, filtering, sorting, or selection semantics.
- Remove existing features because they are visually inconvenient.
- Replace working state management with a different library.
- Introduce mock data into production flows.
- Replace real API data with hardcoded examples.
- Disable tests or suppress errors to make the interface appear successful.

Preserve current behavior while improving presentation.

If a requested visual change requires a functional change, explain the dependency and obtain approval first.

## 6. Tailwind CSS Rules

Use the existing Tailwind CSS installation.

Before changing styling:

- Inspect package.json.
- Inspect the actual Tailwind configuration and CSS entry points.
- Identify the installed version and supported syntax.
- Reuse existing utility conventions and theme tokens.
- Follow the repository's established responsive patterns.
- Keep class names readable and maintainable.
- Reuse existing class-merging and variant utilities where available.

Do not:

- Upgrade Tailwind without approval.
- Introduce a second styling framework.
- Add arbitrary values when an existing token provides the same result.
- Scatter conflicting visual values across repeated components.
- Add excessive conditional class logic to individual pages.
- Replace semantic theme variables with hardcoded colors throughout the codebase.

## 7. shadcn/ui Rules

Inspect components.json and existing UI primitives before making changes.

- Reuse installed shadcn/ui components where appropriate.
- Preserve existing component APIs and customizations.
- Follow the existing component directory and import aliases.
- Use existing Button variants, form controls, dialogs, tables, menus, and overlays where suitable.
- Extend shared components only when the improvement is reusable and justified.
- Avoid creating duplicate versions of existing primitives.
- Avoid blindly overwriting locally customized components with CLI output.
- Verify compatibility before adding any missing component.
- Preserve accessibility and keyboard behavior.

Do not introduce a new component library without explicit approval.

## 8. Component Architecture

Follow the project's existing architecture.

Prefer:

- Reusable components for repeated patterns.
- Shared layout primitives for consistent page structure.
- Small, focused components with clear responsibilities.
- Explicit and maintainable TypeScript types.
- Separation between business logic and presentation when appropriate.
- Existing hooks, utilities, and data-fetching abstractions.

Avoid:

- Duplicating substantial blocks of markup.
- Creating abstractions for trivial one-off elements without a clear benefit.
- Excessive component nesting.
- Unnecessary global state.
- Unrelated refactoring.
- Renaming or moving large numbers of files solely for stylistic preference.

## 9. Implementation Discipline

After approval:

1. Define the exact implementation scope.
2. Identify the shared components and tokens that need modification.
3. Implement changes incrementally.
4. Preserve existing behavior and integration points.
5. Run relevant lint, type-check, and build commands when available.
6. Inspect the rendered result.
7. Fix regressions before proceeding.
8. Summarize changes and remaining risks.

Do not change unrelated parts of the application just because an opportunity for cleanup exists.

If an issue outside the approved scope blocks the work, explain it before expanding the scope.

## 10. Browser QA

Use the browser tooling available in the current environment.

For each redesigned page:

- Open the actual route.
- Inspect the page at 1440px desktop width.
- Inspect the page at 768px tablet width.
- Inspect the page at 390px mobile width.
- Test the primary user workflow.
- Test navigation, menus, dialogs, forms, and table controls affected by the change.
- Check loading, empty, error, and success states when applicable.
- Check for overflow, broken alignment, clipped content, and inconsistent spacing.
- Check browser console and runtime errors.
- Reinspect after visual fixes.

Use representative data whenever possible.

Do not claim a test passed unless it was actually performed.

If authentication, API availability, or browser access prevents a check, report the limitation explicitly.

## 11. Completion Report

At the end of the task, report:

- What changed.
- Which shared components and pages were affected.
- Which existing behaviors were preserved.
- Which automated checks were executed and their results.
- Which viewport sizes were actually inspected.
- Any remaining issues or unverified behavior.

Do not claim full completion when required validation remains outstanding.

## 12. Priority Order

When instructions conflict, follow this order:

1. Explicit user requirements and approved scope.
2. Preservation of existing functionality and data integrity.
3. Security, accessibility, and correctness.
4. `DESIGN.md`.
5. Existing project conventions.
6. Optional visual enhancements.

Never sacrifice functional correctness for visual polish.
