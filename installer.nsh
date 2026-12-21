!macro customInit
  ${If} $INSTDIR == "$LOCALAPPDATA\Programs\Parliament Preview"
    StrCpy $INSTDIR "D:\Programs\Parliament Preview"
  ${EndIf}
  StrCpy $R9 $INSTDIR 2
  ${If} $R9 == "C:"
    StrCpy $INSTDIR "D:\Programs\Parliament Preview"
  ${EndIf}
!macroend
