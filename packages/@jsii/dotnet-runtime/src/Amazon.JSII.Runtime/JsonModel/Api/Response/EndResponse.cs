using Newtonsoft.Json;

namespace Amazon.JSII.JsonModel.Api.Response
{
    [JsonObject(MemberSerialization = MemberSerialization.OptIn)]
    public sealed class EndResponse : IKernelResponse
    {
        public EndResponse(object? result = null)
        {
            Result = result;
        }

        [JsonProperty("pending", DefaultValueHandling = DefaultValueHandling.Ignore)]
        public bool Pending { get; private set; }

        [JsonProperty("result", NullValueHandling = NullValueHandling.Ignore)]
        public object? Result { get; }
    }
}
