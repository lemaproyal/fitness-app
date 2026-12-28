Option Explicit

' Start des PC-Dienstes bei der Windows-Anmeldung, ohne Browser oder Konsole.
Dim dateien, shell, werkzeuge, node
Set dateien = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
werkzeuge = dateien.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = dateien.GetParentFolderName(werkzeuge)
node = shell.ExpandEnvironmentStrings("%ProgramFiles%") & "\nodejs\node.exe"
shell.Run """" & node & """ """ & werkzeuge & "\heimnetz.js"" --hintergrund", 0, False
