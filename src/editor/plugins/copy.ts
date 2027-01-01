import type { Node, Slice } from 'prosemirror-model';

/** Copied text for programs that only take plain text. Formulas are written as LaTeX. */
export function copiedText(slice: Slice, referenceTo: (node: Node) => string): string {
  const inline = (node: Node): string => {
    let text = '';
    node.forEach((child) => {
      if (child.isText) text += child.text;
      else if (child.type.name === 'math_inline') text += `$${child.attrs.latex}$`;
      else if (child.type.name === 'hard_break') text += '\n';
      else if (child.type.name === 'cross_ref') text += referenceTo(child);
      else if (child.type.name === 'citation') text += `[${child.attrs.key}]`;
      else if (child.type.name === 'footnote') text += ` [${inline(child)}]`;
    });
    return text;
  };
  const block = (node: Node): string => {
    const name = node.type.name;
    if (node.isTextblock) return inline(node);
    if (name === 'math_block') return `$$${node.attrs.latex}$$`;
    if (name === 'table_row') return node.children.map((cell) => blocks(cell, ' ')).join('\t');
    if (name === 'table') return blocks(node, '\n');
    if (name === 'bullet_list' || name === 'ordered_list') {
      return node.children.map((item, i) => `${name === 'bullet_list' ? '-' : `${Number(node.attrs.start) + i}.`} ${blocks(item, '\n').replaceAll('\n', '\n  ')}`).join('\n');
    }
    return blocks(node, '\n\n');
  };
  const blocks = (node: { children: readonly Node[] }, separator: string) => node.children.map(block).filter(Boolean).join(separator);
  const { content } = slice;
  return content.firstChild?.isInline ? inline({ forEach: content.forEach.bind(content) } as unknown as Node) : blocks({ children: content.content }, '\n\n');
}
