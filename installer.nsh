!macro customInit
  ${If} $INSTDIR == "$LOCALAPPDATA\Programs\Parliament"
    StrCpy $INSTDIR "D:\Programs\Parliament"
  ${EndIf}
  StrCpy $R9 $INSTDIR 2
  ${If} $R9 == "C:"
    StrCpy $INSTDIR "D:\Programs\Parliament"
  ${EndIf}
!macroend
