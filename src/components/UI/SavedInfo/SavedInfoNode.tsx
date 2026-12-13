// The editor node behind a chip: one piece of saved info that behaves as a single character.
// One backspace deletes it, the arrow keys step over it, and it copies as its expression text.
import { createContext, useContext, type ReactNode } from 'react';
import { $applyNodeReplacement, DecoratorNode, type LexicalNode, type NodeKey, type SerializedLexicalNode, type Spread } from 'lexical';
import { useLexicalNodeSelection } from '@lexical/react/useLexicalNodeSelection';
import type { SavedInfoCatalogue, SavedInfoReference } from '../../../common/SavedInfo';
import { SavedInfoChip } from './SavedInfoChip';

type SerializedSavedInfoNode = Spread<{ reference: SavedInfoReference }, SerializedLexicalNode>;

/** What a chip needs from the input it sits in. */
export const SavedInfoInputContext = createContext<{ catalogue: SavedInfoCatalogue; openChip: (key: NodeKey, el: HTMLElement) => void } | null>(null);

const ChipInEditor = ({ nodeKey, reference }: { nodeKey: NodeKey; reference: SavedInfoReference }) => {
  const ctx = useContext(SavedInfoInputContext);
  const [selected] = useLexicalNodeSelection(nodeKey);
  if (!ctx) return null;
  return <SavedInfoChip reference={reference} catalogue={ctx.catalogue} selected={selected} onClick={(el) => ctx.openChip(nodeKey, el)} />;
};

export class SavedInfoNode extends DecoratorNode<ReactNode> {
  __reference: SavedInfoReference;

  static getType(): string { return 'saved-info'; }
  static clone(node: SavedInfoNode): SavedInfoNode { return new SavedInfoNode(node.__reference, node.__key); }
  static importJSON(json: SerializedSavedInfoNode): SavedInfoNode { return $createSavedInfoNode(json.reference); }

  constructor(reference: SavedInfoReference, key?: NodeKey) {
    super(key);
    this.__reference = reference;
  }

  exportJSON(): SerializedSavedInfoNode { return { ...super.exportJSON(), type: 'saved-info', version: 1, reference: this.__reference }; }
  createDOM(): HTMLElement { const el = document.createElement('span'); el.className = 'saved-info-node'; return el; }
  updateDOM(): false { return false; }
  /** The stored text: this is what the flow saves and what a copy puts on the clipboard. */
  getTextContent(): string { return this.__reference.raw; }
  isInline(): true { return true; }
  isKeyboardSelectable(): true { return true; }
  getReference(): SavedInfoReference { return this.getLatest().__reference; }
  setReference(reference: SavedInfoReference): void { this.getWritable().__reference = reference; }
  decorate(): ReactNode { return <ChipInEditor nodeKey={this.__key} reference={this.__reference} />; }
}

export const $createSavedInfoNode = (reference: SavedInfoReference): SavedInfoNode => $applyNodeReplacement(new SavedInfoNode(reference));
export const $isSavedInfoNode = (node: LexicalNode | null | undefined): node is SavedInfoNode => node instanceof SavedInfoNode;
