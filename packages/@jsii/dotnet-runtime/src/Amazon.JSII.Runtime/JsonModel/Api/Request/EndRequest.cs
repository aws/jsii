using Newtonsoft.Json;
using System;

namespace Amazon.JSII.JsonModel.Api.Request
{
    [JsonObject(MemberSerialization = MemberSerialization.OptIn)]
    public sealed class EndRequest : IKernelRequest
    {
        public EndRequest(string promiseId)
        {
            PromiseId = promiseId ?? throw new ArgumentNullException(nameof(promiseId));
        }

        [JsonProperty("api")]
        public string Api { get; } = "end";

        [JsonProperty("interruptible", DefaultValueHandling = DefaultValueHandling.Ignore)]
        public bool Interruptible { get; set; }

        [JsonProperty("promiseid")]
        public string PromiseId { get; }
    }
}