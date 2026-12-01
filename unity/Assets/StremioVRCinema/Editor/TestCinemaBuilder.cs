using System;
using System.Text.RegularExpressions;
using UdonSharp.Video;
using UdonSharpEditor;
using UnityEditor;
using UnityEditor.Events;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;
using VRC.SDK3.Components;
using VRC.SDKBase;
using VRC.Udon;

namespace StremioVRCinema.Editor
{
    public sealed class TestCinemaBuilder : EditorWindow
    {
        private const string PlayerPath = "Assets/USharpVideo/USharpVideo.prefab";
        private const string ManifestPath = "Assets/StremioVRCinema/Editor/Media.json";
        private static readonly Color Panel = new Color(0.09f, 0.11f, 0.16f);
        private static readonly Color ButtonFill = new Color(0.23f, 0.31f, 0.47f);
        private bool _useMediaRedirects;
        private string _origin = "http://127.0.0.1:8787";

        [Serializable]
        private class MediaEntry
        {
            public string id;
            public string url;
            public string title;
            public string credit;
            public string redirectPath;
        }

        [Serializable]
        private class MediaList
        {
            public MediaEntry[] entries;
        }

        [MenuItem("Tools/StremioVR Cinema/Build Test Cinema")]
        private static void Open()
        {
            GetWindow<TestCinemaBuilder>(true, "Build Test Cinema");
        }

        private void OnGUI()
        {
            EditorGUILayout.HelpBox("Enter the pairing service origin. The builder creates a new scene with a local library panel and a shared player.", MessageType.Info);
            _origin = EditorGUILayout.TextField("Pairing origin", _origin);
            _useMediaRedirects = EditorGUILayout.ToggleLeft("Use public media redirects (experiment)", _useMediaRedirects);
            if (!GUILayout.Button("Create scene")) return;

            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(PlayerPath);
            var manifest = AssetDatabase.LoadAssetAtPath<TextAsset>(ManifestPath);
            if (prefab == null || manifest == null)
            {
                ShowNotification(new GUIContent("Install the pinned USharpVideo release and the cinema assets first."));
                return;
            }

            if (!Uri.TryCreate(_origin.Trim(), UriKind.Absolute, out Uri uri) ||
                (uri.Scheme != Uri.UriSchemeHttps && uri.AbsoluteUri != "http://127.0.0.1:8787/") ||
                uri.AbsolutePath != "/" || uri.Query.Length != 0 || uri.Fragment.Length != 0 || uri.UserInfo.Length != 0)
            {
                ShowNotification(new GUIContent("Use an HTTPS origin or http://127.0.0.1:8787 for a local test."));
                return;
            }

            if (_useMediaRedirects && uri.Scheme != Uri.UriSchemeHttps)
            {
                ShowNotification(new GUIContent("Use an HTTPS Worker origin for redirect builds."));
                return;
            }

            MediaList media = JsonUtility.FromJson<MediaList>(manifest.text);
            if (media?.entries == null || media.entries.Length < 1 || media.entries.Length > 32 ||
                Array.Exists(media.entries, entry => entry == null || !Regex.IsMatch(entry.id ?? "", "^[a-z0-9-]+$") ||
                    !Regex.IsMatch(entry.redirectPath ?? "", "^/v1/media/" + entry.id + "/[1-9][0-9]*$") ||
                    string.IsNullOrEmpty(entry.title) || string.IsNullOrEmpty(entry.credit) ||
                    !Uri.TryCreate(entry.url, UriKind.Absolute, out Uri source) ||
                    source.Scheme != Uri.UriSchemeHttps || source.UserInfo.Length != 0 ||
                    source.Query.Length != 0 || source.Fragment.Length != 0))
            {
                ShowNotification(new GUIContent("Repair the public media manifest."));
                return;
            }

            if (prefab.GetComponent<USharpVideoPlayer>() == null ||
                UdonSharpEditorUtility.GetUdonSharpProgramAsset(typeof(CinemaLibrary)) == null)
            {
                ShowNotification(new GUIContent("Wait for UdonSharp import and compilation, then try again."));
                return;
            }

            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            Build(uri.GetLeftPart(UriPartial.Authority), prefab, media.entries, _useMediaRedirects);
            Close();
        }

        private static void Build(string origin, GameObject prefab, MediaEntry[] media, bool useMediaRedirects)
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var world = new GameObject("Cinema World");
            var descriptor = world.AddComponent<VRCSceneDescriptor>();
            var spawn = new GameObject("Spawn").transform;
            spawn.SetParent(world.transform);
            spawn.position = new Vector3(0f, 0.1f, 0f);
            descriptor.spawns = new[] { spawn };
            new GameObject("EventSystem", typeof(EventSystem), typeof(StandaloneInputModule));

            var floor = GameObject.CreatePrimitive(PrimitiveType.Cube);
            floor.name = "Floor";
            floor.transform.position = new Vector3(0f, -0.15f, 4f);
            floor.transform.localScale = new Vector3(16f, 0.3f, 20f);

            var light = new GameObject("Lighting").AddComponent<Light>();
            light.type = LightType.Directional;
            light.transform.rotation = Quaternion.Euler(45f, -20f, 0f);

            var playerRoot = (GameObject)PrefabUtility.InstantiatePrefab(prefab, scene);
            var player = playerRoot.GetComponent<USharpVideoPlayer>();
            Transform controls = playerRoot.transform.Find("ControlsUI");
            if (player == null || controls == null)
                throw new InvalidOperationException("Use the unmodified USharpVideo v1.0.1 prefab.");
            controls.gameObject.SetActive(false);

            RectTransform panel = CreateCanvas("Private Library", new Vector3(-0.95f, 1.45f, 1.8f), 700, 440, true);
            var library = panel.gameObject.AddUdonSharpComponent<CinemaLibrary>();
            library.importPrefix = origin + "/v1/library/";
            library.player = player;
            library.mediaIds = Array.ConvertAll(media, entry => entry.id);
            library.mediaTitles = Array.ConvertAll(media, entry => entry.title);
            library.mediaUrls = Array.ConvertAll(media, entry => new VRCUrl(useMediaRedirects ? origin + entry.redirectPath : entry.url));

            AddLabel(Place(panel, "Heading", 22, 14, 655, 39), "Private library", 28);
            AddLabel(Place(panel, "Pairing page", 22, 58, 655, 34), "Pair in your browser at " + origin, 18);
            library.importField = AddUrlField(Place(panel, "Import URL", 22, 101, 460, 42));
            library.statusText = AddLabel(Place(panel, "Library status", 22, 146, 655, 41), "", 20);
            library.titleText = AddLabel(Place(panel, "Selected title", 22, 222, 655, 40), "", 25);
            library.detailText = AddLabel(Place(panel, "Selected description", 22, 266, 655, 70), "", 19);

            var backend = UdonSharpEditorUtility.GetBackingUdonBehaviour(library);
            AddButton(panel, backend, "Import", nameof(CinemaLibrary._Import), 494, 101, 183);
            AddButton(panel, backend, "Clear library", nameof(CinemaLibrary._ClearLibrary), 22, 190, 170);
            AddButton(panel, backend, "Offline demo", nameof(CinemaLibrary._ShowOfflineDemo), 204, 190, 170);
            library.previousButton = AddButton(panel, backend, "Previous", nameof(CinemaLibrary._Previous), 22, 370, 147);
            library.nextButton = AddButton(panel, backend, "Next", nameof(CinemaLibrary._Next), 182, 370, 147);
            library.playButton = AddButton(panel, backend, "Play for Everyone", nameof(CinemaLibrary._PlayForEveryone), 427, 370, 250);
            library.previousButton.interactable = library.nextButton.interactable = library.playButton.interactable = false;

            RectTransform info = CreateCanvas("Playback and credits", new Vector3(0f, 0.95f, 9.8f), 1100, 125, false);
            info.localScale = Vector3.one * 0.0045f;
            library.playbackStatus = AddLabel(Place(info, "Playback status", 16, 6, 1068, 30), "", 24);
            string credits = string.Join("\n", Array.ConvertAll(media, entry => entry.credit));
            AddLabel(Place(info, "Media credits", 16, 39, 1068, 80), credits, 20);

            UdonSharpEditorUtility.CopyProxyToUdon(library);
            EditorUtility.SetDirty(backend);
            string sceneName = useMediaRedirects ? "TestCinemaRedirect" : "TestCinema";
            string scenePath = AssetDatabase.GenerateUniqueAssetPath("Assets/StremioVRCinema/" + sceneName + ".unity");
            EditorSceneManager.SaveScene(scene, scenePath);
            Debug.Log("Saved test cinema at " + scenePath);
        }

        private static RectTransform CreateCanvas(string name, Vector3 position, int width, int height, bool interactive)
        {
            var root = new GameObject(name, typeof(RectTransform), typeof(Canvas));
            var rect = root.GetComponent<RectTransform>();
            rect.position = position;
            rect.localScale = Vector3.one * 0.0017f;
            rect.sizeDelta = new Vector2(width, height);
            root.GetComponent<Canvas>().renderMode = RenderMode.WorldSpace;
            if (interactive)
            {
                root.AddComponent<GraphicRaycaster>();
                root.AddComponent<VRCUiShape>();
                var collider = root.GetComponent<BoxCollider>();
                if (collider == null) collider = root.AddComponent<BoxCollider>();
                collider.size = new Vector3(width, height, 1f);
            }
            var backdrop = Place(rect, "Background", 0, 0, width, height).gameObject.AddComponent<Image>();
            backdrop.color = Panel;
            backdrop.raycastTarget = false;
            return rect;
        }

        private static RectTransform Place(Transform parent, string name, int x, int y, int width, int height)
        {
            var rect = new GameObject(name, typeof(RectTransform)).GetComponent<RectTransform>();
            rect.SetParent(parent, false);
            rect.anchorMin = rect.anchorMax = rect.pivot = new Vector2(0f, 1f);
            rect.anchoredPosition = new Vector2(x, -y);
            rect.sizeDelta = new Vector2(width, height);
            return rect;
        }

        private static Text AddLabel(RectTransform rect, string content, int fontSize)
        {
            var text = rect.gameObject.AddComponent<Text>();
            text.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            text.fontSize = fontSize;
            text.text = content;
            text.color = Color.white;
            text.raycastTarget = false;
            text.supportRichText = false;
            return text;
        }

        private static VRCUrlInputField AddUrlField(RectTransform rect)
        {
            var image = rect.gameObject.AddComponent<Image>();
            image.color = ButtonFill;
            var input = rect.gameObject.AddComponent<VRCUrlInputField>();
            input.targetGraphic = image;
            input.navigation = new Navigation { mode = Navigation.Mode.None };
            input.lineType = InputField.LineType.SingleLine;
            input.contentType = InputField.ContentType.Password;
            input.characterLimit = 256;
            input.textComponent = AddLabel(Place(rect, "URL", 8, 6, 444, 30), "", 21);
            input.placeholder = AddLabel(Place(rect, "Placeholder", 8, 6, 444, 30), "Paste your one-use URL", 21);
            return input;
        }

        private static Button AddButton(RectTransform panel, UdonBehaviour backend, string label, string program, int x, int y, int width)
        {
            RectTransform rect = Place(panel, label, x, y, width, 42);
            var image = rect.gameObject.AddComponent<Image>();
            image.color = ButtonFill;
            var button = rect.gameObject.AddComponent<Button>();
            button.targetGraphic = image;
            button.navigation = new Navigation { mode = Navigation.Mode.None };
            var text = AddLabel(Place(rect, "Label", 0, 0, width, 42), label, 19);
            text.alignment = TextAnchor.MiddleCenter;
            UnityEventTools.AddStringPersistentListener(button.onClick, backend.SendCustomEvent, program);
            return button;
        }
    }
}
