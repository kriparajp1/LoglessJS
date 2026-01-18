import * as vscode from 'vscode';

let statusBarItem: vscode.StatusBarItem;

export function activate(context: vscode.ExtensionContext) {
    console.log('LoglessJS is active');

    // Command to remove logs
    let removeLogsCommand = vscode.commands.registerCommand('extension.removeConsoleLogs', () => {
        const editor = vscode.window.activeTextEditor;
        if (editor) {
            removeConsoleLogs(editor);
        }
    });

    // Command to comment logs
    let commentLogsCommand = vscode.commands.registerCommand('extension.commentConsoleLogs', () => {
        const editor = vscode.window.activeTextEditor;
        if (editor) {
            commentConsoleLogs(editor);
        }
    });

    // Command to show menu
    let showMenuCommand = vscode.commands.registerCommand('extension.showLogRemoverMenu', async () => {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            return;
        }

        const document = editor.document;
        const text = document.getText();
        const counts = getLogCounts(text);

        // Step 1: Select Types
        const typeItems: vscode.QuickPickItem[] = [
            { label: `console.log`, description: `${counts.log} occurrences`, picked: counts.log > 0 },
            { label: `console.error`, description: `${counts.error} occurrences`, picked: counts.error > 0 },
            { label: `console.warn`, description: `${counts.warn} occurrences`, picked: counts.warn > 0 },
            { label: `console.info`, description: `${counts.info} occurrences`, picked: counts.info > 0 },
            { label: `console.debug`, description: `${counts.debug} occurrences`, picked: counts.debug > 0 }
        ];

        const selectedTypes = await vscode.window.showQuickPick(typeItems, {
            canPickMany: true,
            placeHolder: 'Select console types'
        });

        if (!selectedTypes || selectedTypes.length === 0) {
            return;
        }

        const types = selectedTypes.map(item => item.label.replace('console.', ''));

        // Step 2: Select Action
        const actionItems: vscode.QuickPickItem[] = [
            { label: 'Remove', description: 'Delete the selected logs' },
            { label: 'Comment', description: 'Comment out the selected logs' }
        ];

        const selectedAction = await vscode.window.showQuickPick(actionItems, {
            placeHolder: 'Select action to perform'
        });

        if (selectedAction) {
            if (selectedAction.label === 'Remove') {
                removeConsoleLogs(editor, types);
            } else {
                commentConsoleLogs(editor, types);
            }
        }
    });

    // Create Status Bar Item
    statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    statusBarItem.command = 'extension.showLogRemoverMenu';
    context.subscriptions.push(statusBarItem);

    const updateLogStatus = () => {
        const editor = vscode.window.activeTextEditor;
        if (editor) {
            const document = editor.document;
            // Only process supported languages
            if (isSupportedLanguage(document.languageId)) {
                const text = document.getText();
                const totalCount = getTotalLogCount(text);

                statusBarItem.text = `$(trash) LoglessJS (${totalCount})`;
                statusBarItem.tooltip = "Click to remove or comment console logs";
                statusBarItem.show();
            } else {
                statusBarItem.hide();
            }
        } else {
            statusBarItem.hide();
        }
    };

    // Listeners
    let activeEditorListener = vscode.window.onDidChangeActiveTextEditor(() => {
        updateLogStatus();
    });

    let saveListener = vscode.workspace.onDidSaveTextDocument(() => {
        updateLogStatus();
    });

    // Live update on typing
    let changeListener = vscode.workspace.onDidChangeTextDocument((event) => {
        if (vscode.window.activeTextEditor && event.document === vscode.window.activeTextEditor.document) {
            updateLogStatus();
        }
    });

    context.subscriptions.push(removeLogsCommand, commentLogsCommand, showMenuCommand, activeEditorListener, saveListener, changeListener);

    // Initial check
    updateLogStatus();
}

function isSupportedLanguage(langId: string): boolean {
    return langId === 'javascript' ||
        langId === 'typescript' ||
        langId === 'javascriptreact' ||
        langId === 'typescriptreact' ||
        langId === 'vue' ||
        langId === 'svelte';
}

export function deactivate() { }

function getLogCounts(text: string): Record<string, number> {
    const counts: Record<string, number> = {
        log: 0,
        error: 0,
        warn: 0,
        info: 0,
        debug: 0
    };

    // Combined regex to match comments AND console logs
    // Group 1 matches comments (// or /* ... */)
    // Group 2 matches console methods
    const regex = /(\/\/.*|\/\*[\s\S]*?\*\/)|(console\.(log|error|warn|info|debug)\s*\()/g;

    let match;
    while ((match = regex.exec(text)) !== null) {
        // If it's a comment (Group 1 is matched), ignore it
        if (match[1]) {
            continue;
        }

        // If it's a console log (Group 2 is matched)
        if (match[2]) {
            if (findEndOfStatement(text, match.index) !== -1) {
                // match[3] captures 'log', 'error', etc. inside group 2
                const type = match[3];
                if (counts[type] !== undefined) {
                    counts[type]++;
                }
            }
        }
    }
    return counts;
}

function getTotalLogCount(text: string): number {
    const counts = getLogCounts(text);
    return Object.values(counts).reduce((a, b) => a + b, 0);
}

function removeConsoleLogs(editor: vscode.TextEditor, types: string[] = ['log', 'error', 'warn', 'info', 'debug']) {
    const document = editor.document;
    const text = document.getText();
    const edits: vscode.Range[] = [];

    const typesPattern = types.join('|');
    const regex = new RegExp(`(\\/\\/.*|\\/\\*[\\s\\S]*?\\*\\/)|(console\\.(${typesPattern})\\s*\\()`, 'g');

    let match;

    while ((match = regex.exec(text)) !== null) {
        if (match[1]) { // Comment matched, skip
            continue;
        }

        if (match[2]) { // Log matched
            const startOffset = match.index;
            const endOffset = findEndOfStatement(text, startOffset);

            if (endOffset !== -1) {
                const startPos = document.positionAt(startOffset);
                const endPos = document.positionAt(endOffset);
                edits.push(new vscode.Range(startPos, endPos));
            }
        }
    }

    editor.edit(editBuilder => {
        for (const range of edits) {
            editBuilder.delete(range);
        }
    });
}

function commentConsoleLogs(editor: vscode.TextEditor, types: string[] = ['log', 'error', 'warn', 'info', 'debug']) {
    const document = editor.document;
    const text = document.getText();

    const typesPattern = types.join('|');
    const regex = new RegExp(`(\\/\\/.*|\\/\\*[\\s\\S]*?\\*\\/)|(console\\.(${typesPattern})\\s*\\()`, 'g');

    interface Replacement {
        range: vscode.Range;
        text: string;
    }
    const replacements: Replacement[] = [];

    let match;
    while ((match = regex.exec(text)) !== null) {
        if (match[1]) { // Comment matched
            continue;
        }

        if (match[2]) { // Log matched
            const startOffset = match.index;
            const endOffset = findEndOfStatement(text, startOffset);

            if (endOffset !== -1) {
                const startPos = document.positionAt(startOffset);
                const endPos = document.positionAt(endOffset);
                const range = new vscode.Range(startPos, endPos);
                const originalText = document.getText(range);

                replacements.push({
                    range: range,
                    text: `/* ${originalText} */`
                });
            }
        }
    }

    editor.edit(editBuilder => {
        for (const rep of replacements) {
            editBuilder.replace(rep.range, rep.text);
        }
    });
}

function findEndOfStatement(text: string, startIndex: number): number {
    // Find the opening parenthesis
    const openParenIndex = text.indexOf('(', startIndex);
    if (openParenIndex === -1) return -1;

    let balance = 1;
    let currentIndex = openParenIndex + 1;
    let inString = false;
    let stringChar = '';

    while (currentIndex < text.length) {
        const char = text[currentIndex];

        // Handle strings to ignore parens inside strings
        if (inString) {
            if (char === '\\') {
                currentIndex++; // Skip escaped char
            } else if (char === stringChar) {
                inString = false;
            }
        } else {
            if (char === '"' || char === "'" || char === '`') {
                inString = true;
                stringChar = char;
            } else if (char === '(') {
                balance++;
            } else if (char === ')') {
                balance--;
                if (balance === 0) {
                    // Check for trailing semicolon and whitespace
                    let endIndex = currentIndex + 1;
                    if (endIndex < text.length && text[endIndex] === ';') {
                        endIndex++;
                    }
                    return endIndex;
                }
            }
        }
        currentIndex++;
    }

    return -1; // Malformed or unclosed
}
