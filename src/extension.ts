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

    const checkLogs = () => {
        const editor = vscode.window.activeTextEditor;
        if (editor) {
            const document = editor.document;
            const text = document.getText();
            const totalCount = getTotalLogCount(text);

            // Update Status Bar
            updateStatusBar(editor);

            if (totalCount > 0) {
                vscode.window.showInformationMessage(
                    `LoglessJS: Found ${totalCount} console log(s).`,
                    'Manage Logs'
                ).then(selection => {
                    if (selection === 'Manage Logs') {
                        vscode.commands.executeCommand('extension.showLogRemoverMenu');
                    }
                });
            }
        } else {
            statusBarItem.hide();
        }
    };

    // Listeners
    let activeEditorListener = vscode.window.onDidChangeActiveTextEditor(() => {
        checkLogs();
    });

    let saveListener = vscode.workspace.onDidSaveTextDocument(() => {
        checkLogs();
    });

    context.subscriptions.push(removeLogsCommand, commentLogsCommand, showMenuCommand, activeEditorListener, saveListener);

    // Initial check
    checkLogs();
}

function updateStatusBar(editor: vscode.TextEditor | undefined) {
    if (editor) {
        const doc = editor.document;
        if (doc.languageId === 'javascript' || doc.languageId === 'typescript' || doc.languageId === 'javascriptreact' || doc.languageId === 'typescriptreact' || doc.languageId === 'vue' || doc.languageId === 'svelte') {
            const text = doc.getText();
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

    const regex = /console\.(log|error|warn|info|debug)\s*\(/g;
    let match;
    while ((match = regex.exec(text)) !== null) {
        if (findEndOfStatement(text, match.index) !== -1) {
            const type = match[1];
            if (counts[type] !== undefined) {
                counts[type]++;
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
    const regex = new RegExp(`console\\.(${typesPattern})\\s*\\(`, 'g');

    let match;

    while ((match = regex.exec(text)) !== null) {
        const startOffset = match.index;
        const endOffset = findEndOfStatement(text, startOffset);

        if (endOffset !== -1) {
            const startPos = document.positionAt(startOffset);
            const endPos = document.positionAt(endOffset);
            edits.push(new vscode.Range(startPos, endPos));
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
    const regex = new RegExp(`console\\.(${typesPattern})\\s*\\(`, 'g');

    interface Replacement {
        range: vscode.Range;
        text: string;
    }
    const replacements: Replacement[] = [];

    let match;
    while ((match = regex.exec(text)) !== null) {
        const startOffset = match.index;
        const endOffset = findEndOfStatement(text, startOffset);

        if (endOffset !== -1) {
            const startPos = document.positionAt(startOffset);
            const endPos = document.positionAt(endOffset);
            const range = new vscode.Range(startPos, endPos);
            const originalText = document.getText(range);

            // Safety check: don't comment if already commented with /* ... */
            // This detection is tricky without a parser, but checking immediate surroundings helps.
            // For now, simple wrap:
            replacements.push({
                range: range,
                text: `/* ${originalText} */`
            });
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
