/**
 * Apply the OpenType 'frac' (fractions) feature to a token stream.
 *
 * Fraction rules are expressed in the GSUB table as Chaining Context
 * Substitution format 3 lookups referenced by the 'frac' feature. Each
 * rule matches a numerator / slash / denominator glyph sequence and its
 * lookup records point at the Ligature (or Single) lookups that replace
 * the matched sequence with a single finished fraction glyph. Lookups may
 * be wrapped in Extension Substitution (lookup type 7) tables.
 *
 * The pass walks the live token stream, evaluates every matching rule and
 * applies the referenced substitution to the anchor token. Component
 * tokens consumed by a ligature are marked deleted, so the resulting glyph
 * list contains one entry per fraction while surrounding whitespace keeps
 * its advance width and original position. The stream is rescanned after
 * every replacement so indices always refer to the current glyph stream.
 */

import { ContextParams } from '../../tokenizer.mjs';

/**
 * Resolve an Extension Substitution (lookup type 7) wrapper to the
 * concrete subtable it wraps.
 * @param {Object} subtable parsed GSUB subtable
 * @return {Object} the concrete subtable
 */
function unwrapExtension(subtable) {
    if (subtable && subtable.extension) {
        return subtable.extension;
    }
    return subtable;
}

/**
 * Current glyph index of a token (the value of its most recent state).
 * @param {Object} token token
 * @return {number|boolean|Array} active state value
 */
function tokenGlyph(token) {
    return token.activeState ? token.activeState.value : null;
}

/**
 * Whether a token has been removed by an earlier substitution.
 * @param {Object} token token
 * @return {boolean}
 */
function tokenDeleted(token) {
    return Boolean(token.state && token.state.deleted);
}

/**
 * Check that a list of coverage tables matches successive live tokens
 * starting at `start`.
 * @param {Array} coverages parsed coverage tables
 * @param {Array} live non-deleted tokens
 * @param {number} start index of the first token to check
 * @param {FeatureQuery} query feature query (used for coverage lookup)
 * @return {boolean}
 */
function matchCoverages(coverages, live, start, query) {
    for (let i = 0; i < coverages.length; i += 1) {
        const token = live[start + i];
        if (!token) {
            return false;
        }
        const glyphIndex = tokenGlyph(token);
        if (typeof glyphIndex !== 'number') {
            return false;
        }
        if (query.font.substitution.getCoverageIndex(coverages[i], glyphIndex) < 0) {
            return false;
        }
    }
    return true;
}

/**
 * Resolve the effective substitution type and evaluator of a lookup
 * record's target lookup, transparently unwrapping extension tables.
 * Only substitution kinds used by fraction rules (single and ligature)
 * are resolved; other kinds return null and are skipped.
 * @param {Object} query feature query
 * @param {Object} lookupTable GSUB lookup referenced by the record
 * @param {Object} wrapper one of the lookup's subtables
 * @return {{type: string, lookup: Function}|null}
 */
function resolveLookup(query, lookupTable, wrapper) {
    let substitutionType = query.getSubstitutionType(lookupTable, wrapper);
    let methodTable = lookupTable;
    let methodSubtable = wrapper;
    if (substitutionType === '71') {
        substitutionType = query.getSubstitutionType(wrapper, wrapper.extension);
        methodTable = wrapper;
        methodSubtable = wrapper.extension;
    }
    if (substitutionType !== '41' && substitutionType !== '11' && substitutionType !== '12') {
        return null;
    }
    const lookup = query.getLookupMethod(methodTable, methodSubtable);
    return { type: substitutionType, lookup };
}

/**
 * Evaluate a lookup record of a matched chaining rule and apply its
 * substitution to the record's anchor token.
 * @param {Object} record GSUB lookup record ({ sequenceIndex, lookupListIndex })
 * @param {Array} live non-deleted tokens
 * @param {number} ruleStart index of the first input glyph of the rule
 * @param {FeatureQuery} query feature query
 * @return {boolean} true when a substitution was applied
 */
function applyLookupRecord(record, live, ruleStart, query) {
    const position = ruleStart + record.sequenceIndex;
    const anchor = live[position];
    if (!anchor) {
        return false;
    }
    const glyphs = live.map(tokenGlyph);
    const contextParams = new ContextParams(glyphs, position);
    const lookupTable = query.getLookupByIndex(record.lookupListIndex);
    if (!lookupTable || !lookupTable.subtables) {
        return false;
    }

    for (let s = 0; s < lookupTable.subtables.length; s += 1) {
        const wrapper = lookupTable.subtables[s];
        const resolved = resolveLookup(query, lookupTable, wrapper);
        if (!resolved) {
            continue;
        }
        const { type, lookup } = resolved;

        if (type === '41') {
            // Ligature substitution: returns the ligature table with the
            // resulting glyph id and the consumed component glyphs.
            const ligature = lookup(contextParams);
            if (ligature && typeof ligature.ligGlyph === 'number') {
                anchor.setState('frac', ligature.ligGlyph);
                const componentCount = (ligature.components || []).length;
                for (let c = 0; c < componentCount; c += 1) {
                    const componentToken = live[position + c + 1];
                    if (componentToken) {
                        componentToken.setState('deleted', true);
                    }
                }
                return true;
            }
        } else if (type === '11' || type === '12') {
            // Single substitution.
            const replacement = lookup(contextParams.current);
            if (typeof replacement === 'number') {
                anchor.setState('frac', replacement);
                return true;
            }
        }
    }
    return false;
}

/**
 * Apply the enabled 'frac' feature to the whole token stream.
 * @this {Bidi}
 */
function applyLatinFractions() {
    const query = this.query;
    if (!query) {
        return;
    }
    const feature = query.getFeature({ tag: 'frac', script: 'latn' });
    if (!feature || feature.FAIL) {
        return;
    }
    const lookupTables = query.getFeatureLookups(feature);
    if (!lookupTables || !lookupTables.length) {
        return;
    }

    let changed = true;
    let passes = 0;
    while (changed && passes < 1024) {
        passes += 1;
        changed = false;
        const tokens = this.tokenizer.tokens;
        const live = [];
        for (let i = 0; i < tokens.length; i += 1) {
            if (!tokenDeleted(tokens[i])) {
                live.push(tokens[i]);
            }
        }

        let applied = false;
        for (let p = 0; p < live.length && !applied; p += 1) {
            for (let l = 0; l < lookupTables.length && !applied; l += 1) {
                const lookupTable = lookupTables[l];
                const subtables = query.getLookupSubtables(lookupTable) || [];
                for (let s = 0; s < subtables.length && !applied; s += 1) {
                    const subtable = unwrapExtension(subtables[s]);
                    if (!subtable || subtable.substFormat !== 3) {
                        continue;
                    }
                    const inputCoverage = subtable.inputCoverage || [];
                    if (!matchCoverages(inputCoverage, live, p, query)) {
                        continue;
                    }
                    if (subtable.lookaheadCoverage && subtable.lookaheadCoverage.length) {
                        if (!matchCoverages(subtable.lookaheadCoverage, live, p + inputCoverage.length, query)) {
                            continue;
                        }
                    }
                    if (subtable.backtrackCoverage && subtable.backtrackCoverage.length) {
                        // Backtrack coverages are ordered nearest-first in
                        // the parsed chaining table; walk backwards from the
                        // first input glyph.
                        let backtrackMatches = true;
                        for (let b = 0; b < subtable.backtrackCoverage.length; b += 1) {
                            const backToken = live[p - 1 - b];
                            if (!backToken ||
                                query.font.substitution.getCoverageIndex(
                                    subtable.backtrackCoverage[b], tokenGlyph(backToken)
                                ) < 0) {
                                backtrackMatches = false;
                                break;
                            }
                        }
                        if (!backtrackMatches) {
                            continue;
                        }
                    }

                    const records = subtable.lookupRecords || [];
                    for (let r = 0; r < records.length; r += 1) {
                        if (applyLookupRecord(records[r], live, p, query)) {
                            changed = true;
                            applied = true;
                            break;
                        }
                    }
                }
            }
        }
    }
}

export default applyLatinFractions;
