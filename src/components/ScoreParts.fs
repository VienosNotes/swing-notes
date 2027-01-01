module App.components.ScoreParts


open System
open App.Types
open App.components
open App.components.Primitives
open App.components.Themes
open Feliz
open Fable.Core

[<Fable.Core.Emit("($0.nativeEvent?.isComposing || $0.keyCode === 229)")>]
let private composing (ev: Browser.Types.KeyboardEvent) : bool = jsNative

let lyricInputOverlay ctx (model: Model) beatIndex =
    Html.input [
        prop.value (model.draft |> Option.defaultValue String.Empty)
        prop.autoFocus true
        prop.onClick (fun ev -> ev.stopPropagation())
        
        prop.onChange (fun (ev:Browser.Types.Event) ->
            let value = (ev.currentTarget :?> Browser.Types.HTMLInputElement).value |> string
            ctx.dispatch (InputText value)
        )        
        
        prop.onKeyDown (fun ev ->
            match ev.key with
            | _ when composing ev -> ()
            | "Enter" ->
                ev.preventDefault()
                ctx.dispatch Commit
            | "Escape" ->
                ev.preventDefault()
                ctx.dispatch Cancel
            | _ -> ()
        )

        prop.onBlur (fun _ ->
            ctx.dispatch Commit
        )

        prop.style [
            style.position.absolute
            style.top 0
            style.left 0
            style.width 200            
            style.height (length.percent 100)

            style.boxSizing.borderBox
            style.padding 4

            style.fontSize 14
            style.border (1, borderStyle.solid, "#66f")
            style.backgroundColor "dimgray"
            style.color "white"
            style.zIndex 10
        ]
    ]
    
let beatCell ctx (model: Model) (beatIndex: Beats) =
    let isEditing i lane =
        model.cursor = Some { beatIndex = i; lane = lane }
        
    let chord =
        model.chords
        |> Map.tryFind beatIndex

    let text =
        chord
        |> Option.map ctx.chordView.Display
        
    Html.div [
        prop.style ([
            style.position.relative
            style.width beatWidthPx
            style.minWidth 0
            style.height beatHeightPx
            style.display.flex
            style.alignItems.center
            style.justifyContent.center
            style.cursor.pointer
            style.backgroundColor defaultBackground
            style.color "gray"
        ] @ (buildStyle text))
        
        prop.title $"第{beatIndex.v / ctx.beatsPerMeasure.v + 1}小節 第{beatIndex.v % ctx.beatsPerMeasure.v + 1}拍のコード"
        prop.onClick (fun _ -> ctx.dispatch (ClickBeat(beatIndex, Chord)))
        
        prop.children [
            Html.div [
                prop.text (text |> Option.defaultValue (beatIndex |> string))
            ]
            if isEditing beatIndex Chord then
                lyricInputOverlay ctx model beatIndex
        ]
    ]    


let lyricCell ctx (model:Model) beatIndex =
    let isEditing i lane =
        model.cursor = Some { beatIndex = i; lane = lane }
    let lyric =
        model.lyrics
        |> Map.tryFind beatIndex

    let text =
        lyric
        |> Option.map _.text
        |> Option.defaultValue String.Empty            
        
    Html.div [
        prop.style [
            style.position.absolute
            style.whitespace.nowrap
            style.textAlign.justify
            style.letterSpacing 20
            style.textJustify.interCharacter
            style.wordBreak.breakAll
            style.bottom 0
            style.left ((beatIndex % ctx.beatsPerMeasure).v * (beatWidthPx + 1))
            style.width beatWidthPx
            style.minHeight 24
            style.zIndex beatIndex.v
        ]
        
        prop.title $"第{beatIndex.v / ctx.beatsPerMeasure.v + 1}小節 第{beatIndex.v % ctx.beatsPerMeasure.v + 1}拍の歌詞"
        prop.onClick (fun _ -> ctx.dispatch (ClickBeat(beatIndex, Lyric)))
        
        prop.children [
            Html.div [
                prop.text text
            ]
            if isEditing beatIndex Lyric then
                lyricInputOverlay ctx model beatIndex
        ]
    ]
    

let bar (ctx: RenderContext) model (barIndex: Bars) =
    vStack
        [
            style.gap 0           
            style.padding 0
        ]
        [
            hStack
                [
                    style.position.relative
                    style.alignItems.center
                    style.overflow.visible
                    style.fontSize 12
                    style.height 24
                ]
                [
                    for i in 0..(ctx.beatsPerMeasure.v-1) -> lyricCell ctx model (Beats (barIndex.v*ctx.beatsPerMeasure.v + i))
                ]
            hStack
                [
                    style.backgroundColor "gray"
                    style.gap 1
                    style.padding 1
            
                ]
                [
                    for i in 0..(ctx.beatsPerMeasure.v-1) -> beatCell ctx model (Beats (barIndex.v *ctx.beatsPerMeasure.v + i))
                ]
        ]

type ScoreRow = {
    first: Bars
    count: int
    padding: int
}

let layoutRows (ctx: RenderContext) (sections: Map<Bars, SectionEvent>) =
    // Only real bars advance the score position. Padding belongs to the first row.
    let boundaries =
        [ yield 0
          for KeyValue(index, _) in sections do
              if index.v > 0 && index.v < ctx.editableBars.v then yield index.v
          yield ctx.editableBars.v ]
    [ for start, stop in List.pairwise boundaries do
          let mutable first = start
          let mutable padding =
              match Map.tryFind (Bars start) sections with
              | Some section -> max 0 (min (ctx.barsPerRow.v - 1) section.padding.v)
              | None -> 0
          while first < stop do
              let count = min (stop - first) (ctx.barsPerRow.v - padding)
              yield { first = Bars first; count = count; padding = padding }
              first <- first + count
              padding <- 0 ]

let sectionEditor ctx (index: Bars) (section: SectionEvent) existing =
    Html.form [
        prop.className "section-editor"
        prop.onSubmit (fun ev -> ev.preventDefault(); ctx.dispatch SaveSection)
        prop.onKeyDown (fun ev ->
            if ev.key = "Escape" && not (composing ev) then ctx.dispatch CancelSection)
        prop.children [
            Html.strong $"第{index.v + 1}小節"
            Html.input [
                prop.autoFocus true
                prop.placeholder "セクション名"
                prop.ariaLabel "セクション名"
                prop.value section.name
                prop.onChange (fun (s: string) -> ctx.dispatch (SetSectionName s))
            ]
            Html.label [
                Html.span "先頭の余白 "
                Html.select [
                    prop.value (string section.padding.v)
                    prop.onChange (fun (s: string) -> ctx.dispatch (SetPadding (Bars (int s))))
                    prop.children [
                        for i in 0 .. ctx.barsPerRow.v - 1 ->
                            Html.option [ prop.value (string i); prop.text $"{i}小節" ]
                    ]
                ]
            ]
            Html.button [
                prop.type'.submit
                prop.disabled (String.IsNullOrWhiteSpace section.name)
                prop.text (if existing then "保存" else "追加")
            ]
            Html.button [
                prop.type'.button
                prop.onClick (fun _ -> ctx.dispatch CancelSection)
                prop.text "キャンセル"
            ]
            if existing then
                Html.button [
                    prop.type'.button
                    prop.className "remove-section"
                    prop.onClick (fun _ -> ctx.dispatch (RemoveSectionLabel index))
                    prop.text "セクションを削除"
                ]
        ]
    ]

let barWidth ctx = ctx.beatsPerMeasure.v * (beatWidthPx + 1) + 1

let barWithLabel ctx model (index: Bars) =
    let section = Map.tryFind index model.sections
    vStack [ style.width (barWidth ctx) ] [
        Html.button [
            prop.className (if section.IsSome then "section-label" else "section-add")
            prop.disabled model.sectionDraft.IsSome
            prop.title $"第{index.v + 1}小節のセクションを編集"
            prop.text (match section with Some s -> s.name | None -> "＋ セクション")
            prop.onClick (fun _ -> ctx.dispatch (EditSection index))
        ]
        bar ctx model index
    ]

let rowView ctx model row =
    hStack [ style.padding 6 ] [
        Html.div [
            prop.className "row-number"
            prop.text $"#{row.first.v + 1}"
        ]
        hStack [ style.marginLeft (row.padding * barWidth ctx) ] [
            for i in 0 .. row.count - 1 ->
                barWithLabel ctx model (Bars (row.first.v + i))
        ]
    ]

let sectionView ctx model =
    vStack [ style.width (42 + ctx.barsPerRow.v * barWidth ctx) ] [
        for row in layoutRows ctx model.sections do
            match model.sectionDraft with
            | Some (index, section) when index.v >= row.first.v && index.v < row.first.v + row.count ->
                sectionEditor ctx index section (Map.containsKey index model.sections)
            | _ -> ()
            Html.div [
                if model.sectionDraft.IsSome then prop.custom ("inert", "")
                prop.children [ rowView ctx model row ]
            ]
    ]

let private performanceRow ctx (model: Model) row =
    let beats = ctx.beatsPerMeasure.v
    let start = row.first.v * beats
    let count = row.count * beats
    let section = Map.tryFind row.first model.sections
    // Reserve the first column on every row so the beats stay aligned.
    let column i = row.padding * beats + i + 2

    // Let each entry use the space up to the next entry in its own lane.
    let lane (className: string) lookup =
        let entries =
            [ for i in 0 .. count - 1 do
                match lookup (Beats (start + i)) with
                | Some text -> yield i, text
                | None -> ()
              yield count, "" ]
        [ for (i, text), (stop, _) in List.pairwise entries ->
            Html.span [
                prop.className className
                prop.style [ style.gridColumn (column i, column stop) ]
                prop.text text
            ] ]

    Html.div [
        prop.className (if section.IsSome then "performance-row section-start" else "performance-row")
        prop.style [ style.custom ("gridTemplateColumns", $"var(--section-width) repeat({ctx.barsPerRow.v * beats}, minmax(0, 1fr))") ]
        prop.children [
            match section with
            | Some label -> yield Html.h2 label.name
            | None -> ()
            for i in 0 .. count - 1 do
                yield Html.div [
                    prop.className (if i % beats = 0 then "pulse downbeat" else "pulse")
                    prop.style [ style.gridColumnStart (column i) ]
                ]
            yield! lane "words" (fun beat -> Map.tryFind beat model.lyrics |> Option.map _.text)
            yield! lane "shape" (fun beat -> Map.tryFind beat model.chords |> Option.map ctx.chordView.Display)
        ]
    ]

let performanceView ctx (model: Model) =
    Html.div [
        prop.className "performance-score"
        prop.children [
            for row in layoutRows ctx model.sections ->
                performanceRow ctx model row
        ]
    ]
