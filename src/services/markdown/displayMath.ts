import type {
  CompileContext,
  Extension as FromMarkdownExtension,
  Token as MdastToken,
} from 'mdast-util-from-markdown'
import type { Node as MdAstNode } from 'mdast'
import { math } from 'micromark-extension-llm-math'

export interface DisplayMathNode extends MdAstNode {
  type: 'displayMath'
  value: string
}

declare module 'mdast' {
  interface RootContentMap {
    displayMath: DisplayMathNode
  }

  interface PhrasingContentMap {
    displayMath: DisplayMathNode
  }
}

type Code = number | null
type State = (code: Code) => State | undefined
type Token = { type: string }
type TokenizerEffects = {
  consume(code: Code): void
  enter(type: string): Token
  exit(type: string): void
}

const mathSyntax = math()
type MathSyntax = typeof mathSyntax
type TextConstruct = Extract<
  NonNullable<MathSyntax['text']> extends readonly (infer Item)[]
    ? Item
    : NonNullable<MathSyntax['text']>[keyof NonNullable<MathSyntax['text']>],
  { tokenize: unknown }
>

/**
 * `\[...\]` is a display formula even when it does not occupy a complete
 * CommonMark flow block. The upstream LLM math extension handles block and
 * `\(...\)` forms, but text-context `\[...\]` otherwise becomes inline math or
 * plain text when its closing marker is followed by punctuation.
 */
const displayTexMathConstruct = {
  name: 'displayTexMath',
  previous: (code: Code) => code !== 92,
  tokenize(effects: TokenizerEffects, ok: State, nok: State): State {
    let token: Token
    return start

    function start(code: Code): State | undefined {
      effects.enter('displayTexMath')
      effects.enter('displayTexMathSequence')
      effects.consume(code)
      return openingBracket
    }

    function openingBracket(code: Code): State | undefined {
      if (code !== 91) {
        return nok(code)
      }
      effects.consume(code)
      effects.exit('displayTexMathSequence')
      return between
    }

    function between(code: Code): State | undefined {
      if (code === null) {
        return nok(code)
      }
      if (code === 92) {
        token = effects.enter('displayTexMathSequence')
        effects.consume(code)
        return closingBracket
      }
      effects.enter('displayTexMathData')
      return data(code)
    }

    function data(code: Code): State | undefined {
      if (code === null || code === 92) {
        effects.exit('displayTexMathData')
        return between(code)
      }
      effects.consume(code)
      return data
    }

    function closingBracket(code: Code): State | undefined {
      if (code === 93) {
        effects.consume(code)
        effects.exit('displayTexMathSequence')
        effects.exit('displayTexMath')
        return ok(code)
      }

      // This backslash starts a TeX command or an escaped backslash, not the
      // closing delimiter.
      token.type = 'displayTexMathData'
      return data(code)
    }
  },
} as unknown as TextConstruct

export const displayTexMathSyntax = {
  text: { [92]: displayTexMathConstruct },
} as unknown as MathSyntax

const displayTexMathFromMarkdown = {
  enter: {
    displayTexMath(this: CompileContext, token: MdastToken) {
      this.enter({ type: 'displayMath', value: '' }, token)
      this.buffer()
    },
  },
  exit: {
    displayTexMath(this: CompileContext, token: MdastToken) {
      const value = this.resume()
      const node = this.stack[this.stack.length - 1] as DisplayMathNode
      this.exit(token)
      node.value = value
    },
    displayTexMathData(this: CompileContext, token: MdastToken) {
      this.config.enter.data.call(this, token)
      this.config.exit.data.call(this, token)
    },
  },
} as unknown as FromMarkdownExtension

export const displayTexMathMdast = displayTexMathFromMarkdown

export type DisplayMathSegment =
  | { type: 'text'; value: string }
  | { type: 'displayMath'; value: string }

const isUnescapedDelimiter = (value: string, index: number, bracket: string) => {
  if (value[index] !== '\\' || value[index + 1] !== bracket) {
    return false
  }
  let precedingBackslashes = 0
  for (let cursor = index - 1; cursor >= 0 && value[cursor] === '\\'; cursor--) {
    precedingBackslashes++
  }
  return precedingBackslashes % 2 === 0
}

/**
 * Split text-node content into plain text and display formulas. Backslashes
 * escaped by another backslash remain literal, matching Markdown semantics.
 */
export const splitTexDisplayMath = (value: string): DisplayMathSegment[] | null => {
  const segments: DisplayMathSegment[] = []
  let segmentStart = 0
  let searchFrom = 0

  while (searchFrom < value.length) {
    const open = value.indexOf('\\[', searchFrom)
    if (open === -1) {
      break
    }
    if (!isUnescapedDelimiter(value, open, '[')) {
      searchFrom = open + 1
      continue
    }

    let closeSearch = open + 2
    let close = -1
    while (closeSearch < value.length) {
      close = value.indexOf('\\]', closeSearch)
      if (close === -1 || isUnescapedDelimiter(value, close, ']')) {
        break
      }
      closeSearch = close + 1
    }
    if (close === -1) {
      break
    }

    if (open > segmentStart) {
      segments.push({ type: 'text', value: value.slice(segmentStart, open) })
    }
    segments.push({ type: 'displayMath', value: value.slice(open + 2, close) })
    segmentStart = close + 2
    searchFrom = segmentStart
  }

  if (segmentStart === 0) {
    return null
  }
  if (segmentStart < value.length) {
    segments.push({ type: 'text', value: value.slice(segmentStart) })
  }
  return segments
}
