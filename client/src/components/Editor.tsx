import { useCallback, useEffect, useRef } from "react";
import Editor from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import * as Y from "yjs";
import { MonacoBinding } from "y-monaco";
import type { Awareness } from "y-protocols/awareness";

const LANG_MAP: Record<string, string> = {
  javascript: "javascript",
  python: "python",
  java: "java",
};

export default function CollabEditor({
  ydoc,
  awareness,
  language,
  username,
  userColor,
}: {
  ydoc: Y.Doc;
  awareness: Awareness;
  language: string;
  username: string;
  userColor: string;
}): JSX.Element {
  const bindingRef = useRef<MonacoBinding | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);

  const onMount = useCallback(
    (editor: monaco.editor.IStandaloneCodeEditor) => {
      editorRef.current = editor;
      const ytext = ydoc.getText("monaco");
      const model = editor.getModel();
      if (!model) return;
      bindingRef.current?.destroy();
      bindingRef.current = new MonacoBinding(
        ytext,
        model,
        new Set([editor]),
        awareness
      );
      awareness.setLocalStateField("user", {
        name: username,
        color: userColor,
      });
    },
    [ydoc, awareness, username, userColor]
  );

  useEffect(() => {
    awareness.setLocalStateField("user", {
      name: username,
      color: userColor,
    });
  }, [awareness, username, userColor]);

  useEffect(() => {
    return () => {
      bindingRef.current?.destroy();
      bindingRef.current = null;
      editorRef.current = null;
    };
  }, []);

  useEffect(() => {
    const ed = editorRef.current;
    const m = ed?.getModel();
    if (!m) return;
    const lid = LANG_MAP[language] ?? "javascript";
    monaco.editor.setModelLanguage(m, lid);
  }, [language]);

  return (
    <div className="h-full min-h-0 w-full">
      <Editor
        height="100%"
        theme="vs-dark"
        defaultLanguage="javascript"
        path="workspace/main"
        onMount={onMount}
        options={{
          fontSize: 14,
          minimap: { enabled: true },
          scrollBeyondLastLine: false,
          automaticLayout: true,
          padding: { top: 8 },
        }}
      />
    </div>
  );
}
