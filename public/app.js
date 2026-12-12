const STORAGE_KEY = "orbit.conversations.v1";
const MEMORY_STORAGE_KEY = "orbit.memories.v1";

const chatList = document.querySelector("#chat-list");
const welcome = document.querySelector("#welcome");
const messageList = document.querySelector("#message-list");
const form = document.querySelector("#chat-form");
const input = document.querySelector("#message-input");
const sendButton = document.querySelector("#send-button");
const sidebar = document.querySelector("#sidebar");
const sidebarScrim = document.querySelector("#sidebar-scrim");
const imageInput = document.querySelector("#image-input");
const attachmentPreview = document.querySelector("#attachment-preview");
const memoryDialog = document.querySelector("#memory-dialog");
const permissionDialog = document.querySelector("#permission-dialog");
const elicitationDialog = document.querySelector("#elicitation-dialog");
const shellDialog = document.querySelector("#shell-dialog");
const loginDialog = document.querySelector("#login-dialog");
const workbench = document.querySelector("#workbench");
const fileExplorer = document.querySelector("#file-explorer");
const editorContent = document.querySelector("#editor-content");
const lineNumbers = document.querySelector("#line-numbers");
const terminalOutput = document.querySelector("#terminal-output");
const modelSetting = document.querySelector("#model-setting");

let conversations = loadConversations();
let memoryNotes = loadMemories();
let activeConversationId = null;
let requestController = null;
let pendingImage = null;
let recognition = null;
let isListening = false;
let toastTimer = null;
let activePermissionRequestId = null;
let activeInteractionRequestId = null;
let currentEditorPath = null;
let editorDirty = false;
let selectedModel = sessionStorage.getItem("orbit.model") || "";
let modelsLoaded = false;

function showLogin() {
  if (document.querySelector("#settings-dialog").open) {
    document.querySelector("#settings-dialog").close();
  }
  if (!loginDialog.open) loginDialog.showModal();
  document.querySelector("#access-code").focus();
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const body = await response.json().catch(() => ({}));
  if (response.status === 401) {
    showLogin();
    throw new Error("Your Orbit session expired. Sign in again to continue.");
  }
  if (!response.ok) throw new Error(body.error || `The request failed (${response.status}).`);
  return body;
}

async function checkAuthentication() {
  try {
    const status = await requestJson("/api/auth/status");
    if (!status.authenticated) showLogin();
    else await loadModels();
  } catch (error) {
    showToast(error.message);
  }
}

async function loadModels() {
  if (modelsLoaded) return;
  const result = await requestJson("/api/models");
  modelSetting.replaceChildren();
  const defaultOption = new Option("Copilot default", "");
  modelSetting.append(defaultOption);
  for (const model of result.models || []) {
    modelSetting.append(new Option(model.name, model.id));
  }
  if (selectedModel && [...modelSetting.options].some((option) => option.value === selectedModel)) {
    modelSetting.value = selectedModel;
  } else {
    selectedModel = "";
    modelSetting.value = "";
  }
  modelsLoaded = true;
}

async function loadDirectory(relativePath = "", container = fileExplorer, depth = 0) {
  const { items } = await requestJson(`/api/workspace/tree?path=${encodeURIComponent(relativePath)}`);
  const rows = document.createDocumentFragment();
  for (const item of items) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = `file-entry ${item.type}`;
    row.style.paddingLeft = `${12 + depth * 14}px`;
    row.title = item.path;
    row.innerHTML = `<span aria-hidden="true">${item.type === "directory" ? "▸" : "◇"}</span>`;
    const label = document.createElement("span");
    label.textContent = item.name;
    row.append(label);
    if (item.type === "directory") {
      let nested = null;
      row.addEventListener("click", async () => {
        if (nested) {
          nested.remove();
          nested = null;
          row.firstElementChild.textContent = "▸";
          return;
        }
        try {
          row.firstElementChild.textContent = "▾";
          nested = document.createElement("div");
          nested.className = "file-children";
          await loadDirectory(item.path, nested, depth + 1);
          row.after(nested);
        } catch (error) {
          nested = null;
          row.firstElementChild.textContent = "▸";
          showToast(error.message);
        }
      });
    } else {
      row.addEventListener("click", () => openWorkspaceFile(item.path));
    }
    rows.append(row);
  }
  container.append(rows);
  if (depth === 0 && items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "file-empty";
    empty.textContent = "No visible project files.";
    container.append(empty);
  }
}

async function refreshWorkspace() {
  fileExplorer.replaceChildren();
  await loadDirectory();
}

function updateEditorState() {
  lineNumbers.textContent = Array.from(
    { length: editorContent.value.split("\n").length },
    (_, index) => String(index + 1)
  ).join("\n");
  document.querySelector("#editor-dirty").hidden = !editorDirty;
  document.querySelector("#save-file").disabled = !editorDirty;
}

async function openWorkspaceFile(filePath) {
  if (editorDirty && !window.confirm(`Discard unsaved changes to ${currentEditorPath}?`)) return;
  try {
    const file = await requestJson(`/api/workspace/file?path=${encodeURIComponent(filePath)}`);
    currentEditorPath = file.path;
    editorContent.value = file.content;
    editorContent.defaultValue = file.content;
    editorContent.hidden = false;
    document.querySelector("#editor-empty").hidden = true;
    document.querySelector("#editor-file-name").textContent = file.path;
    editorDirty = false;
    updateEditorState();
  } catch (error) {
    showToast(error.message);
  }
}

function appendTerminalOutput(command, output, exitCode, timedOut = false) {
  const result = document.createElement("div");
  result.className = "terminal-result";
  const commandLine = document.createElement("div");
  commandLine.className = "terminal-command-line";
  commandLine.textContent = `› ${command}`;
  const outputText = document.createElement("pre");
  outputText.textContent = output || (timedOut ? "Command timed out." : "");
  const status = document.createElement("p");
  status.className = `terminal-exit${exitCode === 0 && !timedOut ? "" : " failed"}`;
  status.textContent = timedOut ? "Stopped after 60 seconds" : `Process exited with code ${exitCode ?? "unknown"}`;
  result.append(commandLine, outputText, status);
  terminalOutput.append(result);
  terminalOutput.scrollTop = terminalOutput.scrollHeight;
}

function loadConversations() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(stored)) return [];
    return stored.filter((conversation) =>
      conversation &&
      typeof conversation.id === "string" &&
      typeof conversation.title === "string" &&
      Array.isArray(conversation.messages)
    );
  } catch {
    return [];
  }
}

function saveConversations() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
  } catch {
    showToast("This browser couldn't save the conversation. Try removing a large image or clearing old chats.");
  }
}

function loadMemories() {
  try {
    const stored = JSON.parse(localStorage.getItem(MEMORY_STORAGE_KEY) || "[]");
    if (!Array.isArray(stored)) return [];
    return stored.filter((note) => typeof note === "string" && note.trim() && note.length <= 1_000).slice(0, 20);
  } catch {
    return [];
  }
}

function saveMemories() {
  try {
    localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(memoryNotes));
  } catch {
    showToast("This browser couldn't save your memories. Free up browser storage and try again.");
  }
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4500);
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function currentConversation() {
  return conversations.find((conversation) => conversation.id === activeConversationId) || null;
}

function createConversation() {
  requestController?.abort();
  const conversation = {
    id: makeId(),
    title: "New conversation",
    messages: [],
    updatedAt: Date.now()
  };
  conversations.unshift(conversation);
  activeConversationId = conversation.id;
  saveConversations();
  render();
  closeSidebar();
  input.focus();
}

function renderHistory() {
  chatList.replaceChildren();
  if (conversations.length === 0) {
    const empty = document.createElement("p");
    empty.className = "history-empty";
    empty.textContent = "Your conversations will show up here.";
    chatList.append(empty);
    return;
  }

  for (const conversation of conversations) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `history-item${conversation.id === activeConversationId ? " active" : ""}`;
    button.setAttribute("aria-label", conversation.title);

    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6a7.5 7.5 0 1 1 17-3.5Z");
    icon.append(path);

    const title = document.createElement("span");
    title.textContent = conversation.title;
    button.append(icon, title);
    button.addEventListener("click", () => {
      requestController?.abort();
      activeConversationId = conversation.id;
      render();
      closeSidebar();
    });
    chatList.append(button);
  }
}

function messageText(message) {
  if (typeof message.content === "string") return message.content;
  return message.content?.find((part) => part?.type === "text")?.text || "";
}

function messageImage(message) {
  if (!Array.isArray(message.content)) return null;
  const url = message.content.find((part) => part?.type === "image_url")?.image_url?.url;
  return typeof url === "string" && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(url)
    ? url
    : null;
}

function appendLinkedText(element, text) {
  const urlPattern = /https?:\/\/[^\s<>]+/g;
  let cursor = 0;
  for (const match of text.matchAll(urlPattern)) {
    const rawUrl = match[0];
    const linkText = rawUrl.replace(/[.,!?;:]+$/, "");
    let url;
    try {
      url = new URL(linkText);
    } catch {
      continue;
    }
    if (!["http:", "https:"].includes(url.protocol)) continue;

    element.append(document.createTextNode(text.slice(cursor, match.index)));
    const link = document.createElement("a");
    link.href = url.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = linkText;
    element.append(link);
    cursor = match.index + linkText.length;
  }
  element.append(document.createTextNode(text.slice(cursor)));
}

function renderMessage(message) {
  const article = document.createElement("article");
  article.className = `message ${message.role}${message.error ? " error" : ""}`;

  if (message.role === "assistant") {
    const avatar = document.createElement("div");
    avatar.className = "message-avatar";
    avatar.textContent = "O";
    avatar.setAttribute("aria-hidden", "true");
    article.append(avatar);
  }

  const content = document.createElement("div");
  content.className = "message-content";
  if (message.role === "assistant") {
    appendLinkedText(content, messageText(message));
  } else {
    content.textContent = messageText(message);
  }
  const body = document.createElement("div");
  body.className = "message-body";
  const imageUrl = messageImage(message);
  if (imageUrl) {
    const image = document.createElement("img");
    image.className = "message-attachment";
    image.src = imageUrl;
    image.alt = "Image attached to this message";
    content.append(image);
  }
  if (message.pending) {
    content.setAttribute("aria-label", "Orbit is thinking");
    const dots = document.createElement("span");
    dots.className = "typing-dots";
    dots.innerHTML = "<span></span><span></span><span></span>";
    content.append(dots);
  }
  body.append(content);

  if (message.role === "assistant" && !message.pending && messageText(message) && "speechSynthesis" in window) {
    const tools = document.createElement("div");
    tools.className = "assistant-message-tools";
    const speakButton = document.createElement("button");
    speakButton.type = "button";
    speakButton.className = "read-aloud-button";
    speakButton.setAttribute("aria-label", "Read response aloud");
    speakButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l5 4V6l-5 4H4Z"/><path d="M17 9a5 5 0 0 1 0 6m2-9a9 9 0 0 1 0 12"/></svg><span>Read aloud</span>';
    speakButton.addEventListener("click", () => {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(messageText(message)));
    });
    tools.append(speakButton);
    body.append(tools);
  }
  article.append(body);
  return article;
}

function renderMemories() {
  const list = document.querySelector("#memory-list");
  list.replaceChildren();
  document.querySelector("#memory-count").textContent = String(memoryNotes.length);
  if (memoryNotes.length === 0) {
    const empty = document.createElement("div");
    empty.className = "memory-empty";
    empty.textContent = "No saved memories yet. Add a preference or detail you want Orbit to remember.";
    list.append(empty);
    return;
  }

  memoryNotes.forEach((note, index) => {
    const item = document.createElement("div");
    item.className = "memory-note";
    const text = document.createElement("p");
    text.textContent = note;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.setAttribute("aria-label", `Delete memory ${index + 1}`);
    remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16m-10 4v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3"/></svg>';
    remove.addEventListener("click", () => {
      memoryNotes.splice(index, 1);
      saveMemories();
      renderMemories();
    });
    item.append(text, remove);
    list.append(item);
  });
}

function render() {
  const conversation = currentConversation();
  const messages = conversation?.messages || [];
  welcome.hidden = messages.length > 0;
  messageList.replaceChildren(...messages.map(renderMessage));
  renderHistory();
  renderMemories();
  if (messages.length > 0) {
    document.querySelector("#conversation").scrollTop = document.querySelector("#conversation").scrollHeight;
  }
}

function updateSendButton() {
  sendButton.disabled = !requestController && !input.value.trim() && !pendingImage;
}

function setStreaming(isStreaming) {
  if (isStreaming) {
    sendButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1"/></svg>';
    sendButton.classList.add("stop-button");
    sendButton.setAttribute("aria-label", "Stop response");
    sendButton.disabled = false;
  } else {
    sendButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5m-7 7 7-7 7 7"/></svg>';
    sendButton.classList.remove("stop-button");
    sendButton.setAttribute("aria-label", "Send message");
    updateSendButton();
  }
}

function parseEventData(frame) {
  const data = frame.split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .join("\n");
  if (!data || data === "[DONE]") return null;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

function describePermission(permission) {
  if (permission.command) return `Shell command:\n${permission.command}`;
  if (permission.fileName) return `${permission.kind === "write" ? "File write" : "File access"}:\n${permission.fileName}`;
  if (permission.toolName) return `Tool:\n${permission.toolName}`;
  return `${permission.kind || "Action"} requested`;
}

function showPermission(permission) {
  activePermissionRequestId = permission.requestId;
  document.querySelector("#permission-detail").textContent = describePermission(permission);
  document.querySelector("#permission-title").textContent =
    permission.kind === "shell"
      ? "Orbit wants to run a command"
      : permission.kind === "write"
        ? "Orbit wants to change a file"
        : "Orbit wants to use a tool";
  if (!permissionDialog.open) permissionDialog.showModal();
}

async function respondToPermission(decision) {
  if (!activePermissionRequestId) return;
  const requestId = activePermissionRequestId;
  try {
    const response = await fetch("/api/permissions/respond", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId, decision })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "The permission response failed.");
  } catch (error) {
    showToast(error.message);
  } finally {
    activePermissionRequestId = null;
    if (permissionDialog.open) permissionDialog.close();
  }
}

function showElicitation(interaction) {
  activeInteractionRequestId = interaction.requestId;
  document.querySelector("#elicitation-title").textContent = interaction.message ? "Orbit needs your input" : "Quick question";
  document.querySelector("#elicitation-message").textContent = interaction.message || "";
  const form = document.querySelector("#elicitation-form");
  form.replaceChildren();
  const schema = interaction.requestedSchema?.properties || {};
  const required = new Set(interaction.requestedSchema?.required || []);

  for (const [name, field] of Object.entries(schema)) {
    const label = document.createElement("label");
    label.className = "elicitation-field";
    label.textContent = field.title || name;
    let control;
    if (field.enum || field.oneOf) {
      control = document.createElement("select");
      const choices = field.oneOf
        ? field.oneOf.map((choice) => ({ value: choice.const, label: choice.title }))
        : field.enum.map((choice) => ({ value: choice, label: choice }));
      for (const choice of choices) {
        const option = document.createElement("option");
        option.value = choice.value;
        option.textContent = choice.label;
        control.append(option);
      }
    } else if (field.type === "boolean") {
      control = document.createElement("select");
      control.append(
        new Option(field.default ? "Yes" : "No", String(Boolean(field.default))),
        new Option(field.default ? "No" : "Yes", String(!Boolean(field.default)))
      );
    } else if (field.type === "number" || field.type === "integer") {
      control = document.createElement("input");
      control.type = "number";
      if (field.minimum !== undefined) control.min = String(field.minimum);
      if (field.maximum !== undefined) control.max = String(field.maximum);
    } else if ((field.maxLength && field.maxLength > 300) || name === "answer") {
      control = document.createElement("textarea");
    } else {
      control = document.createElement("input");
      control.type = field.format === "email" ? "email" : "text";
    }
    control.name = name;
    control.required = required.has(name);
    if (field.default !== undefined && field.type !== "boolean") control.value = String(field.default);
    label.append(control);
    form.append(label);
  }

  if (!elicitationDialog.open) elicitationDialog.showModal();
}

async function respondToElicitation(action) {
  if (!activeInteractionRequestId) return;
  const requestId = activeInteractionRequestId;
  let content = {};
  if (action === "accept") {
    const form = document.querySelector("#elicitation-form");
    if (!form.reportValidity()) return;
    for (const control of form.elements) {
      if (!control.name) continue;
      if (control instanceof HTMLSelectElement && ["true", "false"].includes(control.value)) {
        content[control.name] = control.value === "true";
      } else if (control.type === "number") {
        content[control.name] = control.value ? Number(control.value) : undefined;
      } else {
        content[control.name] = control.value;
      }
    }
  }
  await submitInteraction({ requestId, action, content });
  activeInteractionRequestId = null;
  if (elicitationDialog.open) elicitationDialog.close();
}

async function submitInteraction(payload) {
  try {
    const response = await fetch("/api/interactions/respond", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "The response could not be sent.");
  } catch (error) {
    showToast(error.message);
  }
}

function showShellAuthentication(interaction) {
  activeInteractionRequestId = interaction.requestId;
  document.querySelector("#shell-detail").textContent =
    `${interaction.program || "Shell"} needs authentication.\nDirectory: ${interaction.cwd || "unknown"}\nPrompt: ${interaction.prompt || "Secret value"}`;
  document.querySelector("#shell-value").value = "";
  if (!shellDialog.open) shellDialog.showModal();
  setTimeout(() => document.querySelector("#shell-value").focus(), 0);
}

async function streamResponse(messages, assistantMessage, conversationId) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages,
      memory: memoryNotes,
      conversationId: activeConversationId,
      ...(selectedModel ? { model: selectedModel } : {})
    }),
    signal: requestController.signal
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    if (response.status === 401) showLogin();
    throw new Error(body.error || `The request failed (${response.status}).`);
  }
  if (!response.body) throw new Error("Streaming is not supported by this browser.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const frame = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      const event = parseEventData(frame);
      if (event?.error?.message) throw new Error(event.error.message);
      if (event?.orbit?.type === "permission") showPermission(event.orbit);
      if (event?.orbit?.type === "elicitation") showElicitation(event.orbit);
      if (event?.orbit?.type === "shell") showShellAuthentication(event.orbit);
      if (event?.orbit?.type === "tool") {
        const status = document.createElement("div");
        status.className = "tool-status";
        status.textContent = `Using ${event.orbit.toolName}`;
        messageList.append(status);
      }
      const text = event?.choices?.[0]?.delta?.content;
      if (typeof text === "string") {
        assistantMessage.content += text;
        const currentContent = messageList.lastElementChild?.querySelector(".message-content");
        if (activeConversationId === conversationId && currentContent) {
          currentContent.textContent = assistantMessage.content;
        }
      }
      boundary = buffer.indexOf("\n\n");
    }
    if (done) break;
  }
}

async function sendMessage(text, image = pendingImage) {
  const messageText = text.trim();
  if ((!messageText && !image) || requestController) return;
  const submittedContent = image
    ? [
        { type: "text", text: messageText || "Please describe this image." },
        { type: "image_url", image_url: { url: image.dataUrl } }
      ]
    : messageText;
  const titleText = messageText || `Image: ${image.name}`;
  if (!currentConversation()) {
    const conversation = {
      id: makeId(),
      title: titleText.length > 38 ? `${titleText.slice(0, 38).trim()}…` : titleText,
      messages: [],
      updatedAt: Date.now()
    };
    conversations.unshift(conversation);
    activeConversationId = conversation.id;
  }

  const conversation = currentConversation();
  if (conversation.messages.length === 0) {
    conversation.title = titleText.length > 38 ? `${titleText.slice(0, 38).trim()}…` : titleText;
  }
  const context = conversation.messages
    .filter((message) => !message.error)
    .slice(-39)
    .map(({ role, content }) => ({ role, content }));
  context.push({ role: "user", content: submittedContent });

  conversation.messages.push({ role: "user", content: submittedContent });
  const assistantMessage = { role: "assistant", content: "", pending: true };
  conversation.messages.push(assistantMessage);
  conversation.updatedAt = Date.now();
  requestController = new AbortController();
  input.value = "";
  input.style.height = "auto";
  pendingImage = null;
  renderAttachmentPreview();
  setStreaming(true);
  saveConversations();
  render();

  try {
    await streamResponse(context, assistantMessage, conversation.id);
    assistantMessage.pending = false;
  } catch (error) {
    assistantMessage.pending = false;
    if (error.name === "AbortError") {
      if (!assistantMessage.content) conversation.messages.pop();
    } else {
      assistantMessage.error = true;
      assistantMessage.content = error.message;
    }
  } finally {
    requestController = null;
    conversation.updatedAt = Date.now();
    saveConversations();
    setStreaming(false);
    render();
    input.focus();
  }
}

function closeSidebar() {
  sidebar.classList.remove("open");
  sidebarScrim.classList.remove("visible");
}

function renderAttachmentPreview() {
  attachmentPreview.replaceChildren();
  attachmentPreview.hidden = !pendingImage;
  if (!pendingImage) {
    updateSendButton();
    return;
  }

  const image = document.createElement("img");
  image.src = pendingImage.dataUrl;
  image.alt = "Image ready to send";
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "remove-attachment";
  remove.setAttribute("aria-label", "Remove attached image");
  remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
  remove.addEventListener("click", () => {
    pendingImage = null;
    imageInput.value = "";
    renderAttachmentPreview();
  });
  attachmentPreview.append(image, remove);
  updateSendButton();
}

async function compressImage(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choose a PNG, JPEG, or WebP image.");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("Choose an image smaller than 10 MB.");
  }

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("This image couldn't be prepared. Try another image.");
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("This image couldn't be read. Try another image."));
    reader.readAsDataURL(blob);
  });
  return { name: file.name, dataUrl };
}

async function handleImageSelection() {
  const file = imageInput.files?.[0];
  imageInput.value = "";
  if (!file) return;
  try {
    pendingImage = await compressImage(file);
    renderAttachmentPreview();
  } catch (error) {
    showToast(error.message);
  }
}

function setupVoiceInput() {
  const voiceButton = document.querySelector("#voice-input");
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    voiceButton.disabled = true;
    voiceButton.title = "Voice input isn't supported by this browser.";
    return;
  }

  voiceButton.addEventListener("click", () => {
    if (isListening) {
      recognition.stop();
      return;
    }

    recognition = new SpeechRecognition();
    recognition.lang = navigator.language || "en-US";
    recognition.interimResults = true;
    recognition.continuous = false;
    const startingText = input.value.trim() ? `${input.value.trim()} ` : "";
    recognition.onresult = (event) => {
      let transcript = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        transcript += event.results[index][0].transcript;
      }
      input.value = `${startingText}${transcript}`;
      input.dispatchEvent(new Event("input"));
    };
    recognition.onerror = (event) => {
      if (event.error !== "no-speech" && event.error !== "aborted") {
        showToast(event.error === "not-allowed"
          ? "Allow microphone access in your browser to use voice input."
          : `Voice input failed: ${event.error}.`);
      }
    };
    recognition.onend = () => {
      isListening = false;
      voiceButton.classList.remove("listening");
      voiceButton.setAttribute("aria-label", "Dictate a message");
    };
    try {
      recognition.start();
      isListening = true;
      voiceButton.classList.add("listening");
      voiceButton.setAttribute("aria-label", "Stop voice input");
    } catch {
      showToast("Voice input couldn't start. Try again in a moment.");
    }
  });
}

document.querySelector("#new-chat").addEventListener("click", createConversation);
document.querySelector("#clear-chat").addEventListener("click", createConversation);
document.querySelector("#open-sidebar").addEventListener("click", () => {
  sidebar.classList.add("open");
  sidebarScrim.classList.add("visible");
});
document.querySelector("#close-sidebar").addEventListener("click", closeSidebar);
sidebarScrim.addEventListener("click", closeSidebar);
document.querySelector("#open-memory").addEventListener("click", () => memoryDialog.showModal());
document.querySelector("#close-memory").addEventListener("click", () => memoryDialog.close());
document.querySelector("#memory-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const memoryInput = document.querySelector("#memory-input");
  const note = memoryInput.value.trim();
  if (!note) return;
  if (memoryNotes.length >= 20) {
    showToast("You can save up to 20 memories. Remove one before adding another.");
    return;
  }
  memoryNotes.push(note);
  memoryInput.value = "";
  saveMemories();
  renderMemories();
});
document.querySelector("#attach-image").addEventListener("click", () => imageInput.click());
imageInput.addEventListener("change", handleImageSelection);
document.querySelector("#permission-approve").addEventListener("click", () => respondToPermission("approve-once"));
document.querySelector("#permission-session").addEventListener("click", () => respondToPermission("approve-for-session"));
document.querySelector("#permission-reject").addEventListener("click", () => respondToPermission("reject"));
document.querySelector("#elicitation-form").addEventListener("submit", (event) => {
  event.preventDefault();
  respondToElicitation("accept");
});
document.querySelector("#elicitation-decline").addEventListener("click", () => respondToElicitation("decline"));
document.querySelector("#shell-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!activeInteractionRequestId) return;
  const requestId = activeInteractionRequestId;
  const value = document.querySelector("#shell-value").value;
  await submitInteraction({ requestId, action: "accept", value });
  activeInteractionRequestId = null;
  if (shellDialog.open) shellDialog.close();
});
document.querySelector("#shell-cancel").addEventListener("click", async () => {
  if (!activeInteractionRequestId) return;
  const requestId = activeInteractionRequestId;
  await submitInteraction({ requestId, action: "cancel" });
  activeInteractionRequestId = null;
  if (shellDialog.open) shellDialog.close();
});
setupVoiceInput();

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (requestController) {
    requestController.abort();
    return;
  }
  sendMessage(input.value);
});

input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 180)}px`;
  updateSendButton();
});

document.querySelector("#memory-dialog").addEventListener("click", (event) => {
  if (event.target === memoryDialog) memoryDialog.close();
});

input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    if (!sendButton.disabled) form.requestSubmit();
  }
});

document.querySelectorAll(".suggestion-card").forEach((button) => {
  button.addEventListener("click", () => sendMessage(button.dataset.prompt || ""));
});

document.querySelector("#open-workspace").addEventListener("click", async () => {
  workbench.hidden = false;
  document.querySelector("#open-workspace").setAttribute("aria-expanded", "true");
  document.querySelector("#terminal-cwd").textContent = "workspace";
  if (!fileExplorer.childElementCount) {
    try {
      const { root } = await requestJson("/api/workspace/tree");
      document.querySelector("#workspace-name").textContent = root.split(/[\\/]/).at(-1) || "Project files";
      await refreshWorkspace();
    } catch (error) {
      showToast(error.message);
    }
  }
});
document.querySelector("#close-workspace").addEventListener("click", () => {
  workbench.hidden = true;
  document.querySelector("#open-workspace").setAttribute("aria-expanded", "false");
});
document.querySelector("#refresh-workspace").addEventListener("click", async () => {
  try {
    await refreshWorkspace();
  } catch (error) {
    showToast(error.message);
  }
});
editorContent.addEventListener("input", () => {
  editorDirty = editorContent.value !== editorContent.defaultValue;
  updateEditorState();
});
document.querySelector("#save-file").addEventListener("click", async () => {
  if (!currentEditorPath || !editorDirty) return;
  if (!window.confirm(`Save changes to ${currentEditorPath}?`)) return;
  try {
    await requestJson("/api/workspace/file", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: currentEditorPath, content: editorContent.value })
    });
    editorContent.defaultValue = editorContent.value;
    editorDirty = false;
    updateEditorState();
    showToast("File saved.");
  } catch (error) {
    showToast(error.message);
  }
});
editorContent.addEventListener("scroll", () => {
  lineNumbers.scrollTop = editorContent.scrollTop;
});
document.querySelector("#terminal-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const commandInput = document.querySelector("#terminal-command");
  const command = commandInput.value.trim();
  if (!command) return;
  if (!window.confirm(`Run this command in the project workspace?\n\n${command}`)) return;
  const submitButton = event.currentTarget.querySelector("button");
  commandInput.disabled = true;
  submitButton.disabled = true;
  commandInput.value = "";
  try {
    const result = await requestJson("/api/terminal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command })
    });
    appendTerminalOutput(result.command, result.output, result.exitCode, result.timedOut);
  } catch (error) {
    appendTerminalOutput(command, error.message, 1);
  } finally {
    commandInput.disabled = false;
    submitButton.disabled = false;
    commandInput.focus();
  }
});
document.querySelector("#clear-terminal").addEventListener("click", () => {
  terminalOutput.replaceChildren();
});
document.querySelector("#open-settings").addEventListener("click", async () => {
  try {
    await loadModels();
    const dialog = document.querySelector("#settings-dialog");
    if (!dialog.open) dialog.showModal();
  } catch (error) {
    showToast(error.message);
  }
});
document.querySelector("#close-settings").addEventListener("click", () => {
  document.querySelector("#settings-dialog").close();
});
modelSetting.addEventListener("change", () => {
  selectedModel = modelSetting.value;
  if (selectedModel) sessionStorage.setItem("orbit.model", selectedModel);
  else sessionStorage.removeItem("orbit.model");
});
const themeSetting = document.querySelector("#theme-setting");
themeSetting.value = localStorage.getItem("orbit.theme") || "light";
document.documentElement.dataset.theme = themeSetting.value;
themeSetting.addEventListener("change", () => {
  document.documentElement.dataset.theme = themeSetting.value;
  localStorage.setItem("orbit.theme", themeSetting.value);
});
document.querySelector("#logout").addEventListener("click", async () => {
  try {
    await requestJson("/api/auth/logout", { method: "POST" });
    document.querySelector("#settings-dialog").close();
    showLogin();
  } catch (error) {
    showToast(error.message);
  }
});
document.querySelector("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const errorLabel = document.querySelector("#login-error");
  const submitButton = event.currentTarget.querySelector("button[type=submit]");
  const accessCode = document.querySelector("#access-code").value;
  errorLabel.hidden = true;
  submitButton.disabled = true;
  try {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accessCode })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "Could not sign in.");
    document.querySelector("#access-code").value = "";
    loginDialog.close();
    await loadModels();
  } catch (error) {
    errorLabel.textContent = error.message;
    errorLabel.hidden = false;
  } finally {
    submitButton.disabled = false;
  }
});

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    createConversation();
  }
  if (event.key === "Escape") closeSidebar();
});

render();
checkAuthentication();
