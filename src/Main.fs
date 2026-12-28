namespace App

open App.Types
open App.components
open App.components.ScoreParts
open Elmish.Sub
open Feliz
open Fable.Core
open Fable.Core.JsInterop

module Main =

    
    let beatsPerMeasure = Beats 4

    let private barEnd (beat: Beats) = Bars (beat.v / beatsPerMeasure.v + 1)

    let minimumLength model =
        let lastBar convert events =
            events |> Map.toSeq |> Seq.tryLast |> Option.map (fst >> convert)
        [ lastBar barEnd model.chords
          lastBar barEnd model.lyrics
          lastBar (fun (Bars i) -> Bars (i + 1)) model.sections ]
        |> List.choose id
        |> List.fold max (Bars 0)

    let private commitBeat cursor text model =
        let i = cursor.beatIndex
        let updated =
            match cursor.lane, text with
            | Chord, "" -> { model with chords = Map.remove i model.chords }
            | Lyric, "" -> { model with lyrics = Map.remove i model.lyrics }
            | Chord, _ -> { model with chords = Map.add i { text = text } model.chords }
            | Lyric, _ ->
                let lyric =
                    match Map.tryFind i model.lyrics with
                    | Some existing -> { existing with text = text }
                    | None -> { text = text; mode = Auto }
                { model with lyrics = Map.add i lyric model.lyrics }
        let length = if text = "" then model.songLength else max model.songLength (barEnd i)
        { updated with editing = Idle; songLength = length }

    let update msg model =
        match model.editing, msg with
        | Idle, EditSection bar ->
            let section =
                model.sections
                |> Map.tryFind bar
                |> Option.defaultWith (fun () ->
                    { id = System.Guid.NewGuid(); name = ""; padding = Bars 0 })
            { model with editing = EditingSection (bar, section) }
        | EditingSection (bar, s), SetSectionName name ->
            { model with editing = EditingSection (bar, { s with name = name }) }
        | EditingSection (bar, s), SetPadding padding ->
            { model with editing = EditingSection (bar, { s with padding = padding }) }
        | EditingSection (bar, s), SaveSection when not (System.String.IsNullOrWhiteSpace s.name) ->
            { model with sections = Map.add bar { s with name = s.name.Trim() } model.sections
                         songLength = max model.songLength (Bars (bar.v + 1))
                         editing = Idle }
        | EditingSection (bar, _), RemoveSectionLabel target when bar = target ->
            { model with sections = Map.remove bar model.sections; editing = Idle }
        | EditingSection _, CancelSection -> { model with editing = Idle }
        | Idle, ClickBeat (beatIndex, lane) ->
            let draft =
                match lane with
                | Chord -> Map.tryFind beatIndex model.chords |> Option.map _.text
                | Lyric -> Map.tryFind beatIndex model.lyrics |> Option.map _.text
            { model with editing = EditingBeat ({ beatIndex = beatIndex; lane = lane }, Option.defaultValue "" draft) }
        | EditingBeat (cursor, _), InputText text ->
            { model with editing = EditingBeat (cursor, text) }
        | EditingBeat (cursor, text), Commit -> commitBeat cursor text model
        | EditingBeat _, Cancel -> { model with editing = Idle }
        | Idle, SetSongLength length when length >= minimumLength model && length <= model.editableBars ->
            { model with songLength = length }
        | _ -> model

    let initModel = {
        editing = Idle
        songLength = Bars 0
        editableBars = Bars 80
        lyrics = Map.empty
        chords = Map.empty
        sections = Map.empty
    }

    type Library = {
        ready: bool
        busy: bool
        model: Model
        dispatch: Msg -> unit
        render: ReactElement -> ReactElement
    }

    [<Import("useSongs", "./Songs.jsx")>]
    let private useSongs (options: obj) : Library = jsNative

    [<ReactComponent>]
    let El() =
        importSideEffects "./App.css"
        let library = useSongs {|
            initial = initModel
            encode = Snapshot.encode
            decode = Snapshot.decode initModel
            reduce = fun (action: {| model: Model; msg: Msg |}) -> update action.msg action.model
        |}
        let model, dispatch = library.model, library.dispatch
            
        let defaultCtx = {
            beatsPerMeasure = beatsPerMeasure
            barsPerRow = Bars 4
            editableBars = model.editableBars
            dispatch = dispatch
        }
        
        let lengthControl =
            Html.label [
                Html.span "曲の長さ "
                Html.select [
                    prop.ariaLabel "曲の長さ"
                    prop.disabled model.sectionDraft.IsSome
                    prop.value (string model.songLength.v)
                    prop.onChange (fun (s: string) -> dispatch (SetSongLength (Bars (int s))))
                    prop.children [
                        for i in (minimumLength model).v .. model.editableBars.v ->
                            Html.option [ prop.value (string i); prop.text $"{i}小節" ]
                    ]
                ]
            ]
        Html.div [
            prop.className "workspace"
            prop.children [
                library.render lengthControl
                Html.main [
                    prop.className "sheet"
                    if library.busy then prop.custom ("inert", "")
                    if library.ready then
                        prop.children [sectionView defaultCtx model]
                ]
            ]
        ]
