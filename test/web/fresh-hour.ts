let hour = 0;

/**
 * An hour no earlier test was given. Counted here and not in the test file, which the flake check
 * evaluates again for each run while the modules it imports, and what they remember, stay loaded.
 */
export const freshHour = () => new Date(Date.UTC(2030, 0, 1, hour++));
