"use client";

import { useCallback, useMemo } from "react";
import {
  BaseEditor,
  createEditor,
  Editor,
  Element as SlateElement,
  Transforms,
  type Descendant,
} from "slate";
import {
  Editable,
  Slate,
  useSlate,
  withReact,
  type ReactEditor,
  type RenderElementProps,
  type RenderLeafProps,
} from "slate-react";

type ParagraphElement = {
  type: "paragraph";
  children: FormattedText[];
};

type HeadingElement = {
  type: "heading-one" | "heading-two";
  children: FormattedText[];
};

type ListElement = {
  type: "bulleted-list";
  children: ListItemElement[];
};

type ListItemElement = {
  type: "list-item";
  children: FormattedText[];
};

type QuoteElement = {
  type: "block-quote";
  children: FormattedText[];
};

type CustomElement =
  | ParagraphElement
  | HeadingElement
  | ListElement
  | ListItemElement
  | QuoteElement;

type FormattedText = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
};

declare module "slate" {
  interface CustomTypes {
    Editor: BaseEditor & ReactEditor;
    Element: CustomElement;
    Text: FormattedText;
  }
}

type RichTextEditorProps = {
  value: Descendant[];
  onChange: (value: Descendant[]) => void;
  placeholder?: string;
  readOnly?: boolean;
  editorKey?: string | number;
};

const LIST_TYPES = ["bulleted-list"];

type BlockFormat = CustomElement["type"];
type MarkFormat = keyof Pick<FormattedText, "bold" | "italic" | "underline">;

// 渲染富文本工具栏里的通用按钮样式。
function ToolbarButton({
  active,
  label,
  onMouseDown,
}: {
  active?: boolean;
  label: string;
  onMouseDown: (event: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      onMouseDown={onMouseDown}
      className={`rounded-lg border px-3 py-1.5 text-sm transition ${
        active
          ? "border-blue-500 bg-blue-50 text-blue-600"
          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
      }`}
    >
      {label}
    </button>
  );
}

// 渲染行内样式按钮，并负责切换粗体/斜体/下划线。
function MarkButton({ format, label }: { format: MarkFormat; label: string }) {
  const editor = useSlate();

  return (
    <ToolbarButton
      active={isMarkActive(editor, format)}
      label={label}
      onMouseDown={(event) => {
        event.preventDefault();
        toggleMark(editor, format);
      }}
    />
  );
}

// 渲染块级样式按钮，并负责切换标题、列表和引用。
function BlockButton({
  format,
  label,
}: {
  format: BlockFormat;
  label: string;
}) {
  const editor = useSlate();

  return (
    <ToolbarButton
      active={isBlockActive(editor, format)}
      label={label}
      onMouseDown={(event) => {
        event.preventDefault();
        toggleBlock(editor, format);
      }}
    />
  );
}

// 判断当前选区所在节点是否已经是目标块级类型。
function isBlockActive(editor: Editor, format: BlockFormat) {
  try {
    const [match] = Editor.nodes(editor, {
      match: (node) =>
        !Editor.isEditor(node) &&
        SlateElement.isElement(node) &&
        (node as CustomElement).type === format,
    });

    return Boolean(match);
  } catch {
    return false;
  }
}

// 判断当前选区是否已经启用了某个文本标记。
function isMarkActive(editor: Editor, format: MarkFormat) {
  try {
    const marks = Editor.marks(editor) as FormattedText | null;
    return marks ? marks[format] === true : false;
  } catch {
    return false;
  }
}

// 切换当前选区的行内文本样式。
function toggleMark(editor: Editor, format: MarkFormat) {
  if (isMarkActive(editor, format)) {
    Editor.removeMark(editor, format);
    return;
  }

  Editor.addMark(editor, format, true);
}

// 切换当前节点的块级结构，并处理列表节点的包裹关系。
function toggleBlock(editor: Editor, format: BlockFormat) {
  const isActive = isBlockActive(editor, format);
  const isList = LIST_TYPES.includes(format);

  Transforms.unwrapNodes(editor, {
    match: (node) =>
      !Editor.isEditor(node) &&
      SlateElement.isElement(node) &&
      LIST_TYPES.includes((node as CustomElement).type),
    split: true,
  });

  const newType: BlockFormat =
    isActive ? "paragraph" : isList ? "list-item" : format;

  Transforms.setNodes<CustomElement>(editor, {
    type: newType,
  });

  if (!isActive && isList) {
    const block = {
      type: format,
      children: [],
    } as CustomElement;

    Transforms.wrapNodes(editor, block);
  }
}

// 根据 Slate 节点类型映射实际渲染出来的块级 HTML 结构。
function Element(props: RenderElementProps) {
  const element = props.element as CustomElement;

  switch (element.type) {
    case "heading-one":
      return (
        <h1 {...props.attributes} className="mb-3 text-2xl font-semibold text-slate-900">
          {props.children}
        </h1>
      );
    case "heading-two":
      return (
        <h2 {...props.attributes} className="mb-2 text-lg font-semibold text-slate-900">
          {props.children}
        </h2>
      );
    case "bulleted-list":
      return (
        <ul {...props.attributes} className="mb-4 list-disc pl-6 text-slate-700">
          {props.children}
        </ul>
      );
    case "list-item":
      return (
        <li {...props.attributes} className="mb-1">
          {props.children}
        </li>
      );
    case "block-quote":
      return (
        <blockquote
          {...props.attributes}
          className="mb-4 rounded-r-xl border-l-4 border-blue-200 bg-blue-50/60 px-4 py-2 text-slate-700"
        >
          {props.children}
        </blockquote>
      );
    default:
      return (
        <p {...props.attributes} className="mb-3 leading-7 text-slate-700">
          {props.children}
        </p>
      );
  }
}

// 根据文本标记渲染粗体、斜体和下划线等行内样式。
function Leaf(props: RenderLeafProps) {
  let children = props.children;
  const leaf = props.leaf as FormattedText;

  if (leaf.bold) {
    children = <strong>{children}</strong>;
  }

  if (leaf.italic) {
    children = <em>{children}</em>;
  }

  if (leaf.underline) {
    children = <u>{children}</u>;
  }

  return <span {...props.attributes}>{children}</span>;
}

// 对外暴露富文本编辑器，并通过 key 控制何时重建内部实例。
export default function RichTextEditor({
  value,
  onChange,
  placeholder,
  readOnly = false,
  editorKey = "default",
}: RichTextEditorProps) {
  return (
    <SlateEditorInstance
      key={editorKey}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      readOnly={readOnly}
    />
  );
}

// 真正创建 Slate editor 实例并渲染可编辑区域。
function SlateEditorInstance({
  value,
  onChange,
  placeholder,
  readOnly,
}: Omit<RichTextEditorProps, "editorKey">) {
  const editor = useMemo(() => withReact(createEditor()), []);

  const renderElement = useCallback((props: RenderElementProps) => {
    return <Element {...props} />;
  }, []);

  const renderLeaf = useCallback((props: RenderLeafProps) => {
    return <Leaf {...props} />;
  }, []);

  return (
    <Slate editor={editor} initialValue={value} onValueChange={onChange}>
      {!readOnly ? (
        <div className="mb-4 flex flex-wrap gap-2 border-b border-slate-200 pb-4">
          <MarkButton format="bold" label="B" />
          <MarkButton format="italic" label="I" />
          <MarkButton format="underline" label="U" />
          <BlockButton format="heading-one" label="标题1" />
          <BlockButton format="heading-two" label="标题2" />
          <BlockButton format="bulleted-list" label="列表" />
          <BlockButton format="block-quote" label="引用" />
        </div>
      ) : null}

      <div className="note-scrollbar max-h-[calc(100vh-16rem)] overflow-y-auto pr-2">
        <Editable
          readOnly={readOnly}
          renderElement={renderElement}
          renderLeaf={renderLeaf}
          spellCheck
          autoFocus={false}
          placeholder={placeholder}
          className="min-h-[28rem] rounded-2xl border border-slate-200 bg-white px-5 py-4 text-base outline-none"
        />
      </div>
    </Slate>
  );
}
