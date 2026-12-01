using UdonSharp;
using UnityEngine;
using UnityEngine.UI;
using VRC.SDK3.Components;
using VRC.SDK3.Data;
using VRC.SDK3.StringLoading;
using VRC.SDKBase;
using UdonSharp.Video;

namespace StremioVRCinema
{
    [UdonBehaviourSyncMode(BehaviourSyncMode.None)]
    public class CinemaLibrary : UdonSharpBehaviour
    {
        private const int MaxItems = 32;
        private const int TicketLength = 64;

        public string importPrefix;
        public VRCUrlInputField importField;
        public Text statusText;
        public Text titleText;
        public Text detailText;
        public Text playbackStatus;
        public Button previousButton;
        public Button nextButton;
        public Button playButton;
        public USharpVideoPlayer player;
        public string[] mediaIds;
        public string[] mediaTitles;
        public VRCUrl[] mediaUrls;

        private string[] _titles = new string[MaxItems];
        private string[] _details = new string[MaxItems];
        private int[] _mediaSlots = new int[MaxItems];
        private int _count;
        private int _position;
        private float _expiresAt;
        private float _importDeadline;
        private float _nextPlayTime;
        private VRCUrl _pending;

        private void Start()
        {
            player.RegisterCallbackReceiver(this);
            _ClearLibrary();
        }

        private void Update()
        {
            float now = Time.realtimeSinceStartup;
            if (_expiresAt > 0 && now >= _expiresAt)
            {
                _ClearLibrary();
                statusText.text = "Library expired. Create a new import link.";
            }
            if (_pending != null && now >= _importDeadline)
            {
                _pending = null;
                statusText.text = "Import timed out. Create a new link or open the offline demo.";
            }
        }

        public void _Import()
        {
            if (_pending != null) return;

            VRCUrl url = importField.GetUrl();
            importField.SetUrl(VRCUrl.Empty);
            if (!IsImportUrl(url))
            {
                statusText.text = "Paste an import link from this cinema's pairing page.";
                return;
            }

            ResetLibrary();
            _pending = url;
            _importDeadline = Time.realtimeSinceStartup + 45f;
            statusText.text = "Importing private library…";
            VRCStringDownloader.LoadUrl(url, this);
        }

        private bool IsImportUrl(VRCUrl url)
        {
            if (url == null || string.IsNullOrEmpty(importPrefix)) return false;

            string value = url.Get();
            if (value.Length != importPrefix.Length + TicketLength || !value.StartsWith(importPrefix))
                return false;

            for (int i = importPrefix.Length; i < value.Length; i++)
            {
                char c = value[i];
                if (!(c >= '0' && c <= '9') && !(c >= 'a' && c <= 'f')) return false;
            }
            return true;
        }

        public override void OnStringLoadSuccess(IVRCStringDownload result)
        {
            if (_pending == null || result.Url.Get() != _pending.Get()) return;
            _pending = null;

            if (!LoadLibrary(result.Result))
            {
                ResetLibrary();
                statusText.text = "The service returned an invalid library.";
                return;
            }

            statusText.text = "Private library loaded for 15 minutes or less.";
            UpdateSelection();
        }

        public override void OnStringLoadError(IVRCStringDownload result)
        {
            if (_pending == null || result.Url.Get() != _pending.Get()) return;
            _pending = null;
            statusText.text = "Import failed. Check Allow Untrusted URLs, then create a new link.";
        }

        private bool LoadLibrary(string json)
        {
            if (json.Length > 32768 ||
                !VRCJson.TryDeserializeFromJson(json, out DataToken root) ||
                root.TokenType != TokenType.DataDictionary)
                return false;

            DataDictionary payload = root.DataDictionary;
            if (!payload.TryGetValue("version", TokenType.Double, out DataToken version) || version.Double != 1 ||
                !payload.TryGetValue("cacheSeconds", TokenType.Double, out DataToken seconds) ||
                seconds.Double < 1 || seconds.Double > 900 || seconds.Double != (int)seconds.Double ||
                !payload.TryGetValue("items", TokenType.DataList, out DataToken items))
                return false;

            DataList entries = items.DataList;
            if (entries.Count > MaxItems) return false;

            for (int i = 0; i < entries.Count; i++)
            {
                if (!entries.TryGetValue(i, TokenType.DataDictionary, out DataToken entry)) return false;

                DataDictionary item = entry.DataDictionary;
                if (!item.TryGetValue("title", TokenType.String, out DataToken title) ||
                    title.String.Length == 0 || title.String.Length > 120 ||
                    !item.TryGetValue("description", TokenType.String, out DataToken description) ||
                    description.String.Length > 300 ||
                    !item.TryGetValue("mediaId", out DataToken mediaId) ||
                    (mediaId.TokenType != TokenType.Null && mediaId.TokenType != TokenType.String))
                    return false;

                _titles[i] = title.String;
                _details[i] = description.String;
                _mediaSlots[i] = mediaId.TokenType == TokenType.String ? FindMedia(mediaId.String) : -1;
            }
            _count = entries.Count;
            _expiresAt = Time.realtimeSinceStartup + (float)seconds.Double;
            return true;
        }

        private int FindMedia(string id)
        {
            for (int i = 0; i < mediaIds.Length; i++)
            {
                if (mediaIds[i] == id) return i;
            }
            return -1;
        }

        public void _ClearLibrary()
        {
            _pending = null;
            importField.SetUrl(VRCUrl.Empty);
            ResetLibrary();
            statusText.text = "Paste a mock import link or open the offline demo.";
        }

        public void _ShowOfflineDemo()
        {
            _ClearLibrary();
            for (int i = 0; i < mediaIds.Length; i++)
            {
                _titles[i] = mediaTitles[i];
                _details[i] = "Public test video.";
                _mediaSlots[i] = i;
            }
            _count = mediaIds.Length;
            statusText.text = "Public demo catalog. Playback still requires internet.";
            UpdateSelection();
        }

        private void ResetLibrary()
        {
            _count = 0;
            _position = 0;
            _expiresAt = 0;
            for (int i = 0; i < MaxItems; i++)
            {
                _titles[i] = "";
                _details[i] = "";
                _mediaSlots[i] = -1;
            }
            UpdateSelection();
        }

        public void _Previous()
        {
            if (_position > 0) _position--;
            UpdateSelection();
        }

        public void _Next()
        {
            if (_position + 1 < _count) _position++;
            UpdateSelection();
        }

        private void UpdateSelection()
        {
            bool selected = _count > 0;
            titleText.text = selected ? (_position + 1) + " / " + _count + "  " + _titles[_position] : "No library open";
            bool playable = selected && _mediaSlots[_position] >= 0;
            detailText.text = selected ? _details[_position] + (playable ? "" : "\nUnavailable for shared playback.") : "";
            previousButton.interactable = _position > 0;
            nextButton.interactable = _position + 1 < _count;
            playButton.interactable = playable;
        }

        public void _PlayForEveryone()
        {
            float now = Time.realtimeSinceStartup;
            if (_count == 0 || (_expiresAt > 0 && now >= _expiresAt)) return;

            int slot = _mediaSlots[_position];
            if (slot < 0) return;

            if (!player.CanControlVideoPlayer())
            {
                playbackStatus.text = "This player is locked.";
                return;
            }
            if (now < _nextPlayTime)
            {
                playbackStatus.text = "Wait a few seconds before starting another video.";
                return;
            }

            _nextPlayTime = now + 5.1f;
            player.PlayVideo(mediaUrls[slot]);
        }

        // Local status only. USharpVideo owns all playback synchronization.
        public void OnUSharpVideoLoadStart() { playbackStatus.text = "Starting shared video…"; }
        public void OnUSharpVideoPlay() { playbackStatus.text = "Shared video playing."; }
        public void OnUSharpVideoStop() { playbackStatus.text = ""; }
        public void OnUSharpVideoEnd() { playbackStatus.text = "Shared video ended."; }
        public void OnUSharpVideoError() { playbackStatus.text = "Video failed. Check video URLs and try again."; }
    }
}
